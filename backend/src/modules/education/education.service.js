const prisma = require("../../config/prisma");
const ApiError = require("../../utils/ApiError");
const { recordAuditLog } = require("../../utils/audit");
const { assertCollegeAccess } = require("../../middleware/role.middleware");
const {
  toPrismaEducationPayload,
  formatEducationResponse,
  mapToPrismaEducationType,
  parseSemesterNumber,
  normalizeVerificationStatus
} = require("./education.validation");

class EducationService {
  /**
   * Helper to ensure actor has permission to access student's records
   */
  async assertStudentAccess(actor, studentId) {
    if (!studentId) {
      throw ApiError.badRequest("Student ID is required", null, "STUDENT_ID_REQUIRED");
    }

    if (actor.role === "STUDENT") {
      if (actor.studentId !== studentId) {
        throw ApiError.forbidden("You do not have permission to access another student's education", "FORBIDDEN");
      }
      return;
    }

    // FPC / ADMIN
    const student = await prisma.student.findUnique({
      where: { id: studentId },
      select: { id: true, collegeId: true }
    });

    if (!student) {
      throw ApiError.notFound("Student record not found", "STUDENT_NOT_FOUND");
    }

    assertCollegeAccess(actor, student.collegeId);
  }

  /**
   * Create or upsert an education record
   */
  async createEducation(data, actor) {
    let studentId = data.studentId;

    if (actor.role === "STUDENT") {
      studentId = actor.studentId;
    }

    // 1. Administrative verification metadata cannot be supplied via ordinary creation for ANY role
    if (
      data.verifiedById !== undefined ||
      data.verified_by_id !== undefined ||
      data.verifiedAt !== undefined ||
      data.verified_at !== undefined ||
      data.verificationRemarks !== undefined ||
      data.verification_remarks !== undefined
    ) {
      if (actor.role === "STUDENT") {
        throw ApiError.forbidden("Students cannot supply administrative verification metadata", "FORBIDDEN");
      }
      throw ApiError.badRequest(
        "Administrative verification metadata cannot be supplied via ordinary creation. Please use the dedicated verification endpoint: PATCH /api/education/:id/verify",
        null,
        "ADMINISTRATIVE_METADATA_DISALLOWED"
      );
    }

    // 2. Verification status policy: New records always start as PENDING.
    // Explicit "PENDING" is allowed across all roles for frontend form compatibility.
    // Non-pending status cannot be set via ordinary creation for ANY role.
    const attemptedVerification = data.verificationStatus ?? data.verification_status;
    if (attemptedVerification !== undefined && attemptedVerification !== null && attemptedVerification !== "") {
      const isDefaultPending = String(attemptedVerification).trim().toUpperCase() === "PENDING";
      if (!isDefaultPending) {
        if (actor.role === "STUDENT") {
          throw ApiError.forbidden("Students cannot self-verify education records", "FORBIDDEN");
        }
        throw ApiError.badRequest(
          "Verification status cannot be set via ordinary education creation. New records always start as PENDING. Please use the dedicated verification endpoint: PATCH /api/education/:id/verify",
          null,
          "DIRECT_VERIFICATION_DISALLOWED"
        );
      }
    }

    // 3. Lock status policy: New records always start unlocked (isLocked = false, lockStatus = "UNLOCKED").
    // Explicit unlocked values (false, "UNLOCKED") are allowed across all roles for frontend form compatibility.
    // Locking cannot be set via ordinary creation for ANY role.
    const attemptedLock = data.lockStatus ?? data.lock_status ?? data.isLocked;
    if (attemptedLock !== undefined && attemptedLock !== null && attemptedLock !== "") {
      const isDefaultUnlocked =
        attemptedLock === false ||
        attemptedLock === "false" ||
        String(attemptedLock).trim().toUpperCase() === "UNLOCKED";

      if (!isDefaultUnlocked) {
        if (actor.role === "STUDENT") {
          throw ApiError.forbidden("Students cannot lock education records", "FORBIDDEN");
        }
        throw ApiError.badRequest(
          "Lock status cannot be set via ordinary education creation. New records always start unlocked. Please use the dedicated lock endpoint: PATCH /api/education/:id/lock",
          null,
          "DIRECT_LOCK_DISALLOWED"
        );
      }
    }

    if (!studentId) {
      throw ApiError.badRequest("Student ID is required", null, "STUDENT_ID_REQUIRED");
    }

    await this.assertStudentAccess(actor, studentId);

    const type = mapToPrismaEducationType(data.educationType || data.type);
    const prismaPayload = toPrismaEducationPayload({ ...data, studentId });

    // New education records must ALWAYS begin with verificationStatus = PENDING and isLocked = false, regardless of caller's role
    const initialVerificationStatus = "PENDING";
    const initialIsLocked = false;

    // Check unique constraint @@unique([studentId, type])
    const existing = await prisma.education.findUnique({
      where: {
        studentId_type: {
          studentId,
          type
        }
      }
    });

    if (existing) {
      if ((existing.verificationStatus === "VERIFIED" || existing.isLocked) && actor.role === "STUDENT") {
        throw ApiError.forbidden(
          "Cannot modify education profile: Record is verified and locked. Please submit a profile change request.",
          "EDUCATION_LOCKED"
        );
      }

      const updated = await prisma.education.update({
        where: { id: existing.id },
        data: prismaPayload,
        include: {
          semesterResults: {
            orderBy: { semesterNumber: "asc" },
            include: { documents: true }
          },
          documents: true
        }
      });

      return formatEducationResponse(updated);
    }

    const created = await prisma.education.create({
      data: {
        studentId,
        ...prismaPayload,
        verificationStatus: initialVerificationStatus,
        isLocked: initialIsLocked,
        verifiedById: null,
        verifiedAt: null,
        verificationRemarks: null
      },
      include: {
        semesterResults: {
          orderBy: { semesterNumber: "asc" },
          include: { documents: true }
        },
        documents: true
      }
    });

    return formatEducationResponse(created);
  }

  /**
   * Get all education records with optional filters
   */
  async getEducations(query = {}, actor) {
    const where = {};

    if (actor.role === "STUDENT") {
      where.studentId = actor.studentId;
    } else {
      const targetStudentId = query.studentId || query.student_id;
      if (targetStudentId) {
        await this.assertStudentAccess(actor, targetStudentId);
        where.studentId = targetStudentId;
      } else if (actor.collegeId) {
        where.student = { collegeId: actor.collegeId };
      }
    }

    if (query.educationType || query.education_type || query.type) {
      where.type = mapToPrismaEducationType(query.educationType || query.education_type || query.type);
    }
    if (query.verificationStatus || query.verification_status) {
      where.verificationStatus = query.verificationStatus || query.verification_status;
    }

    const records = await prisma.education.findMany({
      where,
      include: {
        semesterResults: {
          orderBy: { semesterNumber: "asc" },
          include: { documents: true }
        },
        documents: true
      },
      orderBy: [{ startYear: "desc" }, { createdAt: "desc" }]
    });

    return records.map(formatEducationResponse);
  }

  /**
   * Get education record by ID
   */
  async getEducationById(id, actor) {
    const education = await prisma.education.findUnique({
      where: { id },
      include: {
        student: {
          select: {
            id: true,
            usn: true,
            name: true,
            branch: true,
            batch: true,
            collegeId: true
          }
        },
        semesterResults: {
          orderBy: { semesterNumber: "asc" },
          include: { documents: true }
        },
        documents: true
      }
    });

    if (!education) {
      throw ApiError.notFound("Education record not found", "EDUCATION_NOT_FOUND");
    }

    await this.assertStudentAccess(actor, education.studentId);
    return formatEducationResponse(education);
  }

  /**
   * Get all education records for a specific student
   */
  async getEducationsByStudent(studentId, actor) {
    await this.assertStudentAccess(actor, studentId);

    const records = await prisma.education.findMany({
      where: { studentId },
      include: {
        semesterResults: {
          orderBy: { semesterNumber: "asc" },
          include: { documents: true }
        },
        documents: true
      },
      orderBy: [{ startYear: "asc" }, { createdAt: "asc" }]
    });

    return records.map(formatEducationResponse);
  }

  /**
   * Update education record
   */
  async updateEducation(id, data, actor) {
    const existing = await prisma.education.findUnique({
      where: { id },
      include: {
        student: { select: { id: true, collegeId: true } }
      }
    });

    if (!existing) {
      throw ApiError.notFound("Education record not found", "EDUCATION_NOT_FOUND");
    }

    await this.assertStudentAccess(actor, existing.studentId);

    // If record is verified or locked, student cannot modify directly
    if ((existing.verificationStatus === "VERIFIED" || existing.isLocked) && actor.role === "STUDENT") {
      throw ApiError.forbidden(
        "Cannot modify education profile: Record is verified and locked. Please submit a profile change request.",
        "EDUCATION_LOCKED"
      );
    }

    // Neither students nor administrators may modify verification or lock status through ordinary updates
    if (data.verificationStatus !== undefined || data.verification_status !== undefined) {
      if (actor.role === "STUDENT") {
        throw ApiError.forbidden("Students cannot update verification status", "FORBIDDEN");
      }
      throw ApiError.badRequest(
        "Verification status cannot be modified via ordinary updates. Please use the dedicated verification endpoint: PATCH /api/education/:id/verify",
        null,
        "DIRECT_VERIFICATION_DISALLOWED"
      );
    }

    if (data.lockStatus !== undefined || data.lock_status !== undefined || data.isLocked !== undefined) {
      if (actor.role === "STUDENT") {
        throw ApiError.forbidden("Students cannot update lock status", "FORBIDDEN");
      }
      throw ApiError.badRequest(
        "Lock status cannot be modified via ordinary updates. Please use the dedicated lock endpoint: PATCH /api/education/:id/lock",
        null,
        "DIRECT_LOCK_DISALLOWED"
      );
    }

    const updatePayload = {};

    if (data.institutionName !== undefined) {
      updatePayload.institutionName = data.institutionName ? String(data.institutionName).trim() : null;
    }
    if (data.boardOrUniversity !== undefined) updatePayload.boardOrUniversity = data.boardOrUniversity;
    if (data.degreeOrProgram !== undefined || data.degree !== undefined) {
      updatePayload.degree = data.degreeOrProgram || data.degree;
    }
    if (data.department !== undefined) updatePayload.department = data.department;
    if (data.branch !== undefined) updatePayload.branch = data.branch;
    if (data.educationType !== undefined || data.type !== undefined) {
      updatePayload.type = mapToPrismaEducationType(data.educationType || data.type);
    }
    if (data.studyMode !== undefined || data.educationMode !== undefined) {
      updatePayload.educationMode = data.studyMode || data.educationMode;
    }
    if (data.startYear !== undefined) updatePayload.startYear = Number(data.startYear) || null;
    if (data.endYear !== undefined) updatePayload.endYear = Number(data.endYear) || null;
    if (data.marksObtained !== undefined) updatePayload.marksObtained = Number(data.marksObtained) || null;
    if (data.maxMarks !== undefined || data.maximumMarks !== undefined) {
      updatePayload.maximumMarks = Number(data.maxMarks ?? data.maximumMarks) || null;
    }
    if (data.percentage !== undefined) updatePayload.percentage = Number(data.percentage) || null;
    if (data.cgpa !== undefined) updatePayload.cgpa = Number(data.cgpa) || null;
    if (data.institutionalRollNo !== undefined || data.rollNumber !== undefined) {
      updatePayload.rollNumber = data.institutionalRollNo || data.rollNumber;
    }
    if (data.currentSemester !== undefined) {
      updatePayload.currentSemester = parseSemesterNumber(data.currentSemester);
    }
    if (data.status !== undefined || data.courseStatus !== undefined) {
      updatePayload.status = data.status || data.courseStatus;
    }


    const updated = await prisma.education.update({
      where: { id },
      data: updatePayload,
      include: {
        semesterResults: {
          orderBy: { semesterNumber: "asc" },
          include: { documents: true }
        },
        documents: true
      }
    });

    return formatEducationResponse(updated);
  }

  /**
   * Delete education record
   */
  async deleteEducation(id, actor) {
    const existing = await prisma.education.findUnique({
      where: { id },
      include: { student: { select: { id: true, collegeId: true } } }
    });

    if (!existing) {
      throw ApiError.notFound("Education record not found", "EDUCATION_NOT_FOUND");
    }

    await this.assertStudentAccess(actor, existing.studentId);

    if ((existing.verificationStatus === "VERIFIED" || existing.isLocked) && actor.role === "STUDENT") {
      throw ApiError.forbidden(
        "Cannot delete education profile: Record is verified and locked.",
        "EDUCATION_LOCKED"
      );
    }

    await prisma.education.delete({
      where: { id }
    });

    return {
      message: "Education record deleted successfully",
      educationId: id
    };
  }

  /**
   * Update verification status (FPC / ADMIN only)
   */
  async updateVerificationStatus(id, status, remarks = null, actor) {
    if (actor.role === "STUDENT") {
      throw ApiError.forbidden("Students cannot verify education records", "FORBIDDEN");
    }

    const normalizedStatus = normalizeVerificationStatus(status);
    if (!["PENDING", "VERIFIED", "REJECTED"].includes(normalizedStatus)) {
      throw ApiError.badRequest(
        `Invalid verification status: '${status}'. Must be one of: PENDING, VERIFIED, REJECTED`,
        null,
        "INVALID_VERIFICATION_STATUS"
      );
    }

    const existing = await prisma.education.findUnique({
      where: { id },
      include: { student: { select: { id: true, collegeId: true } } }
    });

    if (!existing) {
      throw ApiError.notFound("Education record not found", "EDUCATION_NOT_FOUND");
    }

    assertCollegeAccess(actor, existing.student.collegeId);

    const isReset = normalizedStatus === "PENDING";
    const auditAction = normalizedStatus === "VERIFIED"
      ? "EDUCATION_VERIFIED"
      : (normalizedStatus === "REJECTED" ? "EDUCATION_REJECTED" : "EDUCATION_RESET");

    const executeVerification = async (tx) => {
      const updatedRecord = await tx.education.update({
        where: { id },
        data: {
          verificationStatus: normalizedStatus,
          verifiedById: isReset ? null : actor.id,
          verifiedAt: isReset ? null : new Date(),
          verificationRemarks: remarks || null
          // Do NOT touch isLocked. Verification/rejection must not change lock state.
        },
        include: {
          semesterResults: {
            orderBy: { semesterNumber: "asc" },
            include: { documents: true }
          },
          documents: true
        }
      });

      await recordAuditLog(tx, {
        actor,
        targetStudentId: existing.studentId,
        entityType: "EDUCATION",
        entityId: id,
        action: auditAction,
        fieldName: "verificationStatus",
        oldValue: existing.verificationStatus,
        newValue: normalizedStatus,
        reason: remarks || null,
        metadata: {
          educationId: id,
          studentId: existing.studentId,
          educationType: existing.type,
          previousStatus: existing.verificationStatus,
          status: normalizedStatus,
          remarks: remarks || null
        }
      });

      return updatedRecord;
    };

    let updated;
    if (typeof prisma.$transaction === "function") {
      updated = await prisma.$transaction(async (tx) => {
        return await executeVerification(tx);
      });
    } else {
      updated = await executeVerification(prisma);
    }

    return formatEducationResponse(updated);
  }

  /**
   * Update lock status (FPC / ADMIN only)
   */
  async updateLockStatus(id, status, actor, remarks = null) {
    if (actor.role === "STUDENT") {
      throw ApiError.forbidden("Students cannot lock or unlock education records", "FORBIDDEN");
    }

    const isLocking = status === "LOCKED" || status === true;
    const isUnlocking = status === "UNLOCKED" || status === false;
    if (!isLocking && !isUnlocking) {
      throw ApiError.badRequest(
        `Invalid lock status: '${status}'. Must be LOCKED or UNLOCKED`,
        null,
        "INVALID_LOCK_STATUS"
      );
    }

    const targetLocked = isLocking;

    const existing = await prisma.education.findUnique({
      where: { id },
      include: { student: { select: { id: true, collegeId: true } } }
    });

    if (!existing) {
      throw ApiError.notFound("Education record not found", "EDUCATION_NOT_FOUND");
    }

    assertCollegeAccess(actor, existing.student.collegeId);

    const executeLockUpdate = async (tx) => {
      const updatedRecord = await tx.education.update({
        where: { id },
        data: {
          isLocked: targetLocked
          // Do NOT touch verificationStatus. Lock/unlock must not change verification status.
        },
        include: {
          semesterResults: {
            orderBy: { semesterNumber: "asc" },
            include: { documents: true }
          },
          documents: true
        }
      });

      await recordAuditLog(tx, {
        actor,
        targetStudentId: existing.studentId,
        entityType: "EDUCATION",
        entityId: id,
        action: targetLocked ? "EDUCATION_LOCKED" : "EDUCATION_UNLOCKED",
        fieldName: "isLocked",
        oldValue: String(Boolean(existing.isLocked)),
        newValue: String(targetLocked),
        reason: remarks || (targetLocked ? "Education record locked" : "Education record unlocked"),
        metadata: {
          educationId: id,
          studentId: existing.studentId,
          educationType: existing.type,
          previousLockState: Boolean(existing.isLocked),
          lockState: targetLocked,
          verificationStatus: existing.verificationStatus,
          remarks: remarks || null
        }
      });

      return updatedRecord;
    };

    let updated;
    if (typeof prisma.$transaction === "function") {
      updated = await prisma.$transaction(async (tx) => {
        return await executeLockUpdate(tx);
      });
    } else {
      updated = await executeLockUpdate(prisma);
    }

    return formatEducationResponse(updated);
  }

  /**
   * Calculate education gaps between consecutive qualifications for a student
   */
  async calculateEducationGaps(studentId, actor) {
    await this.assertStudentAccess(actor, studentId);

    const records = await prisma.education.findMany({
      where: { studentId },
      orderBy: [{ startYear: "asc" }, { endYear: "asc" }]
    });

    const gaps = [];
    if (!records || records.length < 2) {
      return {
        studentId,
        totalGaps: 0,
        gaps
      };
    }

    for (let i = 0; i < records.length - 1; i++) {
      const current = records[i];
      const next = records[i + 1];

      if (current.endYear && next.startYear && next.startYear > current.endYear) {
        const gapYears = next.startYear - current.endYear;
        if (gapYears > 0) {
          const prevDesc = current.institutionName
            ? `${current.degree || current.type} at ${current.institutionName}`
            : `${current.degree || current.type}`;
          const nextDesc = next.institutionName
            ? `${next.degree || next.type} (${next.branch ? next.branch + " at " : ""}${next.institutionName})`
            : `${next.degree || next.type}${next.branch ? ` (${next.branch})` : ""}`;

          gaps.push({
            gapYears: `${gapYears} Years Gap`,
            gapYearsCount: gapYears,
            gapBetween: `${prevDesc} and ${nextDesc}`,
            reason: "Calculated by System",
            verificationStatus: "VERIFIED",
            lockStatus: "LOCKED",
            fromEducationId: current.id,
            toEducationId: next.id
          });
        }
      }
    }

    return {
      studentId,
      totalGaps: gaps.length,
      gaps
    };
  }
}

module.exports = new EducationService();
