const crypto = require("crypto");
const path = require("path");
const fs = require("fs");
const prisma = require("../../config/prisma");
const env = require("../../config/env");
const ApiError = require("../../utils/ApiError");
const { assertCollegeAccess } = require("../../middleware/role.middleware");
const { removeUploadedFileSafe } = require("../../middleware/upload.middleware");
const {
  formatDocumentResponse,
  mapToPrismaDocumentType
} = require("./document.validation");
const {
  getSafeBaseUploadDir,
  resolveSafeUploadPath,
  getSafeQuarantineDir
} = require("../../utils/storage");

class DocumentService {
  /**
   * Helper to verify education exists and actor has access
   */
  async assertEducationAccess(educationId, actor) {
    const education = await prisma.education.findUnique({
      where: { id: educationId },
      include: {
        student: {
          select: { id: true, userId: true, collegeId: true }
        }
      }
    });

    if (!education) {
      throw ApiError.notFound("Associated education record not found", "EDUCATION_NOT_FOUND");
    }

    if (actor.role === "STUDENT") {
      if (education.studentId !== actor.studentId) {
        throw ApiError.forbidden("You do not have permission to attach documents to this education record", "FORBIDDEN");
      }
    } else {
      assertCollegeAccess(actor, education.student?.collegeId);
    }

    return education;
  }

  /**
   * Create document metadata or save uploaded document record
   */
  async createDocument(data, actor, file = null) {
    let educationId = data.educationId;

    // If attached to semesterResult, derive educationId if not directly supplied
    if (data.semesterResultId) {
      const semesterResult = await prisma.semesterResult.findUnique({
        where: { id: data.semesterResultId },
        include: {
          education: {
            include: { student: { select: { id: true, userId: true, collegeId: true } } }
          }
        }
      });

      if (!semesterResult) {
        throw ApiError.notFound("Associated semester result not found", "SEMESTER_RESULT_NOT_FOUND");
      }

      if (!educationId) {
        educationId = semesterResult.educationId;
      } else if (educationId !== semesterResult.educationId) {
        throw ApiError.badRequest("semesterResultId does not belong to specified educationId", null, "INVALID_SEMESTER_RESULT");
      }
    }

    if (!educationId) {
      // If student has an undergraduate course, default to it if only 1 exists
      if (actor.role === "STUDENT" && actor.studentId) {
        const studentEducations = await prisma.education.findMany({
          where: { studentId: actor.studentId }
        });
        if (studentEducations.length === 1) {
          educationId = studentEducations[0].id;
        } else {
          throw ApiError.badRequest("educationId is required to attach a document", null, "EDUCATION_ID_REQUIRED");
        }
      } else {
        throw ApiError.badRequest("educationId is required to attach a document", null, "EDUCATION_ID_REQUIRED");
      }
    }

    await this.assertEducationAccess(educationId, actor);

    let fileName;
    let storageKey;
    let fileUrl;
    let mimeType;
    let sizeBytes;

    if (file) {
      const safeFilename = path.basename(file.filename);
      fileName = path.basename(file.originalname);
      storageKey = file.storageKey ? String(file.storageKey) : `documents/${safeFilename}`;
      resolveSafeUploadPath(storageKey);
      fileUrl = file.publicUrl || `/uploads/${storageKey}`;
      mimeType = file.mimetype;
      sizeBytes = file.size;
    } else {
      // Ignore client-supplied storageKey completely. Storage keys are strictly generated on server.
      const rawExt = path.extname(data.fileName || ".pdf").toLowerCase();
      const safeExt = [".pdf", ".jpg", ".jpeg", ".png", ".webp"].includes(rawExt) ? rawExt : ".pdf";
      storageKey = `documents/${crypto.randomUUID()}${safeExt}`;
      resolveSafeUploadPath(storageKey);
      fileName = data.fileName ? path.basename(data.fileName) : `document${safeExt}`;
      fileUrl = data.fileUrl || `/uploads/${storageKey}`;
      mimeType = data.mimeType || "application/pdf";
      sizeBytes = Number(data.fileSize || data.sizeBytes || 0);
    }

    const type = mapToPrismaDocumentType(data.documentType || data.type);

    try {
      const doc = await prisma.educationDocument.create({
        data: {
          educationId,
          semesterResultId: data.semesterResultId || null,
          type,
          fileName: fileName || "document.pdf",
          storageKey,
          fileUrl: fileUrl || null,
          mimeType,
          sizeBytes,
          verificationStatus: "PENDING",
          uploadedById: actor?.id || null
        },
        include: {
          education: true,
          semesterResult: true,
          uploadedBy: {
            select: { id: true, email: true }
          }
        }
      });

      return formatDocumentResponse(doc);
    } catch (err) {
      if (file) {
        await removeUploadedFileSafe(file).catch(() => {});
      }
      throw err;
    }
  }

  /**
   * Get all documents with optional filters
   */
  async getDocuments(query = {}, actor) {
    const where = {};

    if (actor.role === "STUDENT") {
      where.education = {
        studentId: actor.studentId
      };
    } else if (actor.collegeId) {
      where.education = {
        student: { collegeId: actor.collegeId }
      };
    }

    if (query.educationId || query.education_id) {
      where.educationId = query.educationId || query.education_id;
    }
    if (query.semesterResultId || query.semester_result_id) {
      where.semesterResultId = query.semesterResultId || query.semester_result_id;
    }
    if (query.documentType || query.document_type || query.type) {
      where.type = mapToPrismaDocumentType(query.documentType || query.document_type || query.type);
    }
    if (query.verificationStatus || query.verification_status) {
      where.verificationStatus = query.verificationStatus || query.verification_status;
    }

    const docs = await prisma.educationDocument.findMany({
      where,
      include: {
        education: true,
        semesterResult: true,
        uploadedBy: {
          select: { id: true, email: true }
        }
      },
      orderBy: { createdAt: "desc" }
    });

    return docs.map(formatDocumentResponse);
  }

  /**
   * Get single document metadata by ID
   */
  async getDocumentById(id, actor) {
    const doc = await prisma.educationDocument.findUnique({
      where: { id },
      include: {
        education: {
          include: {
            student: { select: { id: true, userId: true, collegeId: true } }
          }
        },
        semesterResult: true,
        uploadedBy: {
          select: { id: true, email: true }
        }
      }
    });

    if (!doc) {
      throw ApiError.notFound("Document not found", "DOCUMENT_NOT_FOUND");
    }

    if (actor.role === "STUDENT") {
      if (doc.education.studentId !== actor.studentId) {
        throw ApiError.forbidden("You do not have permission to view this document", "FORBIDDEN");
      }
    } else {
      assertCollegeAccess(actor, doc.education.student?.collegeId);
    }

    return formatDocumentResponse(doc);
  }

  /**
   * Get all documents for an education record
   */
  async getDocumentsByEducation(educationId, actor) {
    await this.assertEducationAccess(educationId, actor);

    const docs = await prisma.educationDocument.findMany({
      where: { educationId },
      include: {
        education: true,
        semesterResult: true,
        uploadedBy: {
          select: { id: true, email: true }
        }
      },
      orderBy: { createdAt: "desc" }
    });

    return docs.map(formatDocumentResponse);
  }

  /**
   * Get all documents for a semester result
   */
  async getDocumentsBySemesterResult(semesterResultId, actor) {
    const semesterResult = await prisma.semesterResult.findUnique({
      where: { id: semesterResultId },
      include: {
        education: {
          include: { student: { select: { id: true, userId: true, collegeId: true } } }
        }
      }
    });

    if (!semesterResult) {
      throw ApiError.notFound("Semester result not found", "SEMESTER_RESULT_NOT_FOUND");
    }

    if (actor.role === "STUDENT") {
      if (semesterResult.education.studentId !== actor.studentId) {
        throw ApiError.forbidden("You do not have permission to view documents for this semester result", "FORBIDDEN");
      }
    } else {
      assertCollegeAccess(actor, semesterResult.education.student?.collegeId);
    }

    const docs = await prisma.educationDocument.findMany({
      where: { semesterResultId },
      include: {
        education: true,
        semesterResult: true,
        uploadedBy: {
          select: { id: true, email: true }
        }
      },
      orderBy: { createdAt: "desc" }
    });

    return docs.map(formatDocumentResponse);
  }

  /**
   * Get all documents for a student
   */
  async getDocumentsByStudent(studentId, actor) {
    if (actor.role === "STUDENT") {
      if (studentId !== actor.studentId) {
        throw ApiError.forbidden("You do not have permission to view another student's documents", "FORBIDDEN");
      }
    } else {
      const student = await prisma.student.findUnique({
        where: { id: studentId },
        select: { id: true, collegeId: true }
      });
      if (!student) {
        throw ApiError.notFound("Student record not found", "STUDENT_NOT_FOUND");
      }
      assertCollegeAccess(actor, student.collegeId);
    }

    const docs = await prisma.educationDocument.findMany({
      where: {
        education: { studentId }
      },
      include: {
        education: true,
        semesterResult: true,
        uploadedBy: {
          select: { id: true, email: true }
        }
      },
      orderBy: { createdAt: "desc" }
    });

    return docs.map(formatDocumentResponse);
  }

  /**
   * Update document metadata
   */
  async updateDocument(id, data, actor) {
    const existing = await prisma.educationDocument.findUnique({
      where: { id },
      include: {
        education: {
          include: { student: { select: { id: true, userId: true, collegeId: true } } }
        }
      }
    });

    if (!existing) {
      throw ApiError.notFound("Document record not found", "DOCUMENT_NOT_FOUND");
    }

    if (actor.role === "STUDENT") {
      if (existing.education.studentId !== actor.studentId) {
        throw ApiError.forbidden("You do not have permission to update this document", "FORBIDDEN");
      }
      if (existing.verificationStatus === "VERIFIED") {
        throw ApiError.forbidden("Cannot modify verified document metadata", "DOCUMENT_LOCKED");
      }
    } else {
      assertCollegeAccess(actor, existing.education.student?.collegeId);
    }

    const updatePayload = {};
    if (data.fileName) updatePayload.fileName = data.fileName;
    if (data.fileUrl) updatePayload.fileUrl = data.fileUrl;
    if (data.documentType || data.type) {
      updatePayload.type = mapToPrismaDocumentType(data.documentType || data.type);
    }
    if (data.fileSize !== undefined || data.sizeBytes !== undefined) {
      updatePayload.sizeBytes = Number(data.fileSize ?? data.sizeBytes);
    }
    if (data.mimeType !== undefined) updatePayload.mimeType = data.mimeType;

    const updated = await prisma.educationDocument.update({
      where: { id },
      data: updatePayload,
      include: {
        education: true,
        semesterResult: true,
        uploadedBy: {
          select: { id: true, email: true }
        }
      }
    });

    return formatDocumentResponse(updated);
  }

  /**
   * Delete document record and associated file
   */
  async deleteDocument(id, actor) {
    const existing = await prisma.educationDocument.findUnique({
      where: { id },
      include: {
        education: {
          include: { student: { select: { id: true, userId: true, collegeId: true } } }
        }
      }
    });

    if (!existing) {
      throw ApiError.notFound("Document record not found", "DOCUMENT_NOT_FOUND");
    }

    if (actor.role === "STUDENT") {
      if (existing.education.studentId !== actor.studentId) {
        throw ApiError.forbidden("You do not have permission to delete this document", "FORBIDDEN");
      }
      if (existing.verificationStatus === "VERIFIED") {
        throw ApiError.forbidden("Cannot delete verified document", "DOCUMENT_LOCKED");
      }
    } else {
      assertCollegeAccess(actor, existing.education.student?.collegeId);
    }

    // Safe Quarantine & Deletion Strategy:
    // 1. Resolve safe absolute path and verify file properties
    let originalFilePath = null;
    let quarantinedFilePath = null;

    if (existing.storageKey) {
      try {
        originalFilePath = resolveSafeUploadPath(existing.storageKey, env.uploadDir, { mustBeFile: true });
        if (originalFilePath && fs.existsSync(originalFilePath)) {
          // Resolve canonical quarantine directory and verify against symlinks
          const quarantineDir = getSafeQuarantineDir(env.uploadDir);

          // Re-validate quarantine directory immediately before moving file
          const qStat = fs.lstatSync(quarantineDir);
          if (qStat.isSymbolicLink() || !qStat.isDirectory()) {
            throw ApiError.badRequest("Quarantine directory corrupted", null, "SYMLINK_NOT_PERMITTED");
          }

          const tempFileName = `${crypto.randomUUID()}-${path.basename(originalFilePath)}`;
          const targetQuarantinePath = path.join(quarantineDir, tempFileName);

          // Verify target stays inside quarantineDir
          const resolvedTarget = path.resolve(targetQuarantinePath);
          const safeQPrefix = quarantineDir.endsWith(path.sep) ? quarantineDir : quarantineDir + path.sep;
          if (!resolvedTarget.startsWith(safeQPrefix)) {
            throw ApiError.badRequest("Quarantine target path escape", null, "PATH_TRAVERSAL_DETECTED");
          }

          await fs.promises.rename(originalFilePath, resolvedTarget);
          quarantinedFilePath = resolvedTarget;
        }
      } catch (err) {
        if (
          err.code === "PATH_TRAVERSAL_DETECTED" ||
          err.code === "SYMLINK_NOT_PERMITTED" ||
          err.code === "INVALID_FILE_TYPE"
        ) {
          throw err;
        }
        // If file missing or harmless error, proceed to DB deletion
      }
    }

    // 2. Perform DB deletion
    try {
      await prisma.educationDocument.delete({
        where: { id }
      });
    } catch (dbErr) {
      // 3. Database deletion failed: restore file from quarantine
      if (quarantinedFilePath && originalFilePath && fs.existsSync(quarantinedFilePath)) {
        try {
          const canonicalUpload = fs.realpathSync(path.resolve(env.uploadDir));
          const safePrefix = canonicalUpload.endsWith(path.sep) ? canonicalUpload : canonicalUpload + path.sep;
          if (path.resolve(originalFilePath).startsWith(safePrefix)) {
            await fs.promises.rename(quarantinedFilePath, originalFilePath);
          } else {
            console.error("Refusing to restore file outside upload directory:", originalFilePath);
          }
        } catch (restoreErr) {
          console.error("Failed to restore quarantined file on DB delete failure:", restoreErr.message);
        }
      }
      throw dbErr;
    }

    // 4. Database deletion succeeded: permanently remove quarantined file
    if (quarantinedFilePath && fs.existsSync(quarantinedFilePath)) {
      try {
        const stat = fs.lstatSync(quarantinedFilePath);
        if (stat.isSymbolicLink()) {
          console.error("Quarantined file is a symbolic link, refusing to unlink target");
        } else {
          await fs.promises.unlink(quarantinedFilePath);
        }
      } catch (unlinkErr) {
        console.error("Quarantine cleanup failure:", unlinkErr.message);
      }
    }

    return {
      message: "Document deleted successfully",
      documentId: id
    };
  }
}

const documentService = new DocumentService();
documentService.resolveSafeUploadPath = resolveSafeUploadPath;
documentService.getSafeQuarantineDir = getSafeQuarantineDir;

module.exports = documentService;
module.exports.resolveSafeUploadPath = resolveSafeUploadPath;
module.exports.getSafeQuarantineDir = getSafeQuarantineDir;
