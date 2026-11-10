const prisma = require("../../config/prisma");

class DocumentService {
  /**
   * Create document metadata
   */
  async createDocument(data) {
    // If attached to education, verify education exists
    if (data.educationId) {
      const education = await prisma.education.findUnique({
        where: { id: data.educationId }
      });
      if (!education) {
        const error = new Error("Associated education record not found");
        error.statusCode = 404;
        throw error;
      }
      if (!data.studentId && education.studentId) {
        data.studentId = education.studentId;
      }
    }

    // If attached to semesterResult, verify semesterResult exists
    if (data.semesterResultId) {
      const semesterResult = await prisma.semesterResult.findUnique({
        where: { id: data.semesterResultId },
        include: { education: true }
      });
      if (!semesterResult) {
        const error = new Error("Associated semester result not found");
        error.statusCode = 404;
        throw error;
      }
      if (!data.educationId && semesterResult.educationId) {
        data.educationId = semesterResult.educationId;
      }
      if (!data.studentId && semesterResult.education?.studentId) {
        data.studentId = semesterResult.education.studentId;
      }
    }

    return await prisma.document.create({
      data: {
        educationId: data.educationId || null,
        semesterResultId: data.semesterResultId || null,
        studentId: data.studentId || null,
        documentType: data.documentType,
        fileName: data.fileName,
        fileUrl: data.fileUrl,
        fileSize: data.fileSize || null,
        mimeType: data.mimeType || null,
        uploadedBy: data.uploadedBy || null
      },
      include: {
        education: {
          select: {
            id: true,
            institutionName: true,
            degreeOrProgram: true,
            educationType: true
          }
        },
        semesterResult: {
          select: {
            id: true,
            semester: true,
            sgpa: true,
            cgpa: true
          }
        }
      }
    });
  }

  /**
   * Get all documents with optional filters
   */
  async getDocuments(query = {}) {
    const where = {};

    if (query.educationId || query.education_id) {
      where.educationId = query.educationId || query.education_id;
    }
    if (query.semesterResultId || query.semester_result_id) {
      where.semesterResultId = query.semesterResultId || query.semester_result_id;
    }
    if (query.studentId || query.student_id) {
      where.studentId = query.studentId || query.student_id;
    }
    if (query.documentType || query.document_type) {
      where.documentType = query.documentType || query.document_type;
    }

    return await prisma.document.findMany({
      where,
      include: {
        education: {
          select: {
            id: true,
            institutionName: true,
            degreeOrProgram: true,
            educationType: true
          }
        },
        semesterResult: {
          select: {
            id: true,
            semester: true,
            sgpa: true,
            cgpa: true
          }
        }
      },
      orderBy: { createdAt: "desc" }
    });
  }

  /**
   * Get single document metadata by ID
   */
  async getDocumentById(id) {
    return await prisma.document.findUnique({
      where: { id },
      include: {
        education: true,
        semesterResult: true,
        student: {
          select: {
            id: true,
            name: true,
            usn: true
          }
        }
      }
    });
  }

  /**
   * Get all documents for an education record
   */
  async getDocumentsByEducation(educationId) {
    return await prisma.document.findMany({
      where: { educationId },
      include: {
        semesterResult: true
      },
      orderBy: { createdAt: "desc" }
    });
  }

  /**
   * Get all documents for a semester result
   */
  async getDocumentsBySemesterResult(semesterResultId) {
    return await prisma.document.findMany({
      where: { semesterResultId },
      orderBy: { createdAt: "desc" }
    });
  }

  /**
   * Get all documents for a student
   */
  async getDocumentsByStudent(studentId) {
    return await prisma.document.findMany({
      where: { studentId },
      include: {
        education: true,
        semesterResult: true
      },
      orderBy: { createdAt: "desc" }
    });
  }

  /**
   * Update document metadata
   */
  async updateDocument(id, data) {
    const existing = await prisma.document.findUnique({ where: { id } });
    if (!existing) {
      const error = new Error("Document metadata record not found");
      error.statusCode = 404;
      throw error;
    }

    const updatePayload = {};
    if (data.fileName) updatePayload.fileName = data.fileName;
    if (data.fileUrl) updatePayload.fileUrl = data.fileUrl;
    if (data.documentType) updatePayload.documentType = data.documentType;
    if (data.fileSize !== undefined) updatePayload.fileSize = data.fileSize;
    if (data.mimeType !== undefined) updatePayload.mimeType = data.mimeType;
    if (data.uploadedBy !== undefined) updatePayload.uploadedBy = data.uploadedBy;
    if (data.educationId !== undefined) updatePayload.educationId = data.educationId;
    if (data.semesterResultId !== undefined) updatePayload.semesterResultId = data.semesterResultId;

    return await prisma.document.update({
      where: { id },
      data: updatePayload,
      include: {
        education: true,
        semesterResult: true
      }
    });
  }

  /**
   * Delete document metadata
   */
  async deleteDocument(id) {
    const existing = await prisma.document.findUnique({ where: { id } });
    if (!existing) {
      const error = new Error("Document metadata record not found");
      error.statusCode = 404;
      throw error;
    }

    return await prisma.document.delete({
      where: { id }
    });
  }
}

module.exports = new DocumentService();

