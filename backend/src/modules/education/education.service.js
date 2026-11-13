const prisma = require("../../config/prisma");

class EducationService {
  /**
   * Create an education record
   */
  async createEducation(data) {
    return await prisma.education.create({
      data: {
        studentId: data.studentId,
        institutionName: data.institutionName,
        boardOrUniversity: data.boardOrUniversity,
        degreeOrProgram: data.degreeOrProgram,
        department: data.department,
        branch: data.branch,
        educationType: data.educationType,
        studyMode: data.studyMode || "Full Time",
        startYear: data.startYear,
        endYear: data.endYear,
        marksObtained: data.marksObtained,
        maxMarks: data.maxMarks,
        percentage: data.percentage,
        cgpa: data.cgpa,
        verificationStatus: data.verificationStatus || "PENDING",
        lockStatus: data.lockStatus || "UNLOCKED",
        institutionalRollNo: data.institutionalRollNo,
        currentSemester: data.currentSemester,
        passoutBatch: data.passoutBatch
      },
      include: {
        semesterResults: {
          orderBy: { semester: "asc" }
        },
        documents: true
      }
    });
  }

  /**
   * Get all education records with optional filters
   */
  async getEducations(query = {}) {
    const where = {};

    if (query.studentId || query.student_id) {
      where.studentId = query.studentId || query.student_id;
    }
    if (query.educationType || query.education_type) {
      where.educationType = query.educationType || query.education_type;
    }
    if (query.verificationStatus || query.verification_status) {
      where.verificationStatus = query.verificationStatus || query.verification_status;
    }
    if (query.lockStatus || query.lock_status) {
      where.lockStatus = query.lockStatus || query.lock_status;
    }

    return await prisma.education.findMany({
      where,
      include: {
        semesterResults: {
          orderBy: { semester: "asc" },
          include: { documents: true }
        },
        documents: true
      },
      orderBy: [{ startYear: "desc" }, { createdAt: "desc" }]
    });
  }

  /**
   * Get education record by ID
   */
  async getEducationById(id) {
    return await prisma.education.findUnique({
      where: { id },
      include: {
        student: {
          select: {
            id: true,
            usn: true,
            name: true,
            branch: true,
            batch: true
          }
        },
        semesterResults: {
          orderBy: { semester: "asc" },
          include: { documents: true }
        },
        documents: true
      }
    });
  }

  /**
   * Get all education records for a specific student
   */
  async getEducationsByStudent(studentId) {
    return await prisma.education.findMany({
      where: { studentId },
      include: {
        semesterResults: {
          orderBy: { semester: "asc" },
          include: { documents: true }
        },
        documents: true
      },
      orderBy: [{ startYear: "asc" }, { createdAt: "asc" }]
    });
  }

  /**
   * Update education record
   */
  async updateEducation(id, data, actor) {
    const existing = await prisma.education.findUnique({ where: { id } });
    if (!existing) {
      const error = new Error("Education record not found");
      error.statusCode = 404;
      throw error;
    }

    // Check lock status: if record is locked, disallow modifications unless unlocking
    if (existing.lockStatus === "LOCKED" && data.lockStatus !== "UNLOCKED") {
      const error = new Error("Cannot modify education profile: Record is locked. Please unlock first.");
      error.statusCode = 403;
      throw error;
    }

    // Prevent unauthorized student updates to protected verification or lock fields
    if (actor && actor.role === "STUDENT") {
      if (data.verificationStatus !== undefined || data.lockStatus !== undefined) {
        const error = new Error("Students are not authorized to modify verificationStatus or lockStatus");
        error.statusCode = 403;
        throw error;
      }
    }

    const updatePayload = {};
    const allowedFields = [
      "institutionName",
      "boardOrUniversity",
      "degreeOrProgram",
      "department",
      "branch",
      "educationType",
      "studyMode",
      "startYear",
      "endYear",
      "marksObtained",
      "maxMarks",
      "percentage",
      "cgpa",
      "verificationStatus",
      "lockStatus",
      "institutionalRollNo",
      "currentSemester",
      "passoutBatch"
    ];

    for (const field of allowedFields) {
      if (data[field] !== undefined) {
        updatePayload[field] = data[field];
      }
    }

    return await prisma.education.update({
      where: { id },
      data: updatePayload,
      include: {
        semesterResults: {
          orderBy: { semester: "asc" },
          include: { documents: true }
        },
        documents: true
      }
    });
  }

  /**
   * Delete education record
   */
  async deleteEducation(id) {
    const existing = await prisma.education.findUnique({ where: { id } });
    if (!existing) {
      const error = new Error("Education record not found");
      error.statusCode = 404;
      throw error;
    }

    if (existing.lockStatus === "LOCKED") {
      const error = new Error("Cannot delete education profile: Record is locked.");
      error.statusCode = 403;
      throw error;
    }

    return await prisma.education.delete({
      where: { id }
    });
  }

  /**
   * Update verification status (e.g. by admin/FPC)
   */
  async updateVerificationStatus(id, status, actor) {
    if (actor && actor.role === "STUDENT") {
      const error = new Error("Students are not authorized to modify verificationStatus");
      error.statusCode = 403;
      throw error;
    }

    const existing = await prisma.education.findUnique({ where: { id } });
    if (!existing) {
      const error = new Error("Education record not found");
      error.statusCode = 404;
      throw error;
    }

    return await prisma.education.update({
      where: { id },
      data: { verificationStatus: status }
    });
  }

  /**
   * Update lock status
   */
  async updateLockStatus(id, status, actor) {
    if (actor && actor.role === "STUDENT") {
      const error = new Error("Students are not authorized to modify lockStatus");
      error.statusCode = 403;
      throw error;
    }

    const existing = await prisma.education.findUnique({ where: { id } });
    if (!existing) {
      const error = new Error("Education record not found");
      error.statusCode = 404;
      throw error;
    }

    return await prisma.education.update({
      where: { id },
      data: { lockStatus: status }
    });
  }

  /**
   * Calculate education gaps between consecutive qualifications for a student
   * As displayed in the UI:
   * "Education Gaps: 1 Years Gap, Gap Between: 12th at ... and B.E. at ..., Reason: Calculated by System"
   */
  async calculateEducationGaps(studentId) {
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
          const prevDesc = `${current.degreeOrProgram || current.educationType} at ${current.institutionName}`;
          const nextDesc = `${next.degreeOrProgram || next.educationType} (${next.branch ? next.branch + " at " : ""}${next.institutionName})`;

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
