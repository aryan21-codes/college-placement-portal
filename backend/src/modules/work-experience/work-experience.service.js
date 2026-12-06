const prisma = require("../../config/prisma");
const ApiError = require("../../utils/ApiError");

class WorkExperienceService {
  /**
   * Fetch all internship and work experience records for a student,
   * sorted by currently working first (isCurrent: desc), then newest start date (startDate: desc).
   */
  async listWorkExperiences(studentId) {
    if (!studentId) {
      throw ApiError.notFound("Student profile not linked to this account", "STUDENT_PROFILE_MISSING");
    }

    return await prisma.workExperience.findMany({
      where: { studentId },
      orderBy: [
        { isCurrent: "desc" },
        { startDate: "desc" }
      ]
    });
  }

  /**
   * Fetch a single work experience record by ID, verifying student ownership.
   */
  async getWorkExperienceById(id, studentId) {
    if (!studentId) {
      throw ApiError.notFound("Student profile not linked to this account", "STUDENT_PROFILE_MISSING");
    }

    const record = await prisma.workExperience.findUnique({
      where: { id }
    });

    if (!record) {
      throw ApiError.notFound("Work experience record not found", "EXPERIENCE_NOT_FOUND");
    }

    if (record.studentId !== studentId) {
      throw ApiError.forbidden("You can only access your own experience records", "FORBIDDEN");
    }

    return record;
  }

  /**
   * Create a new work experience record for the student.
   */
  async createWorkExperience(studentId, data) {
    if (!studentId) {
      throw ApiError.notFound("Student profile not linked to this account", "STUDENT_PROFILE_MISSING");
    }

    const student = await prisma.student.findUnique({
      where: { id: studentId }
    });

    if (!student) {
      throw ApiError.notFound("Student record not found", "STUDENT_NOT_FOUND");
    }

    const isCurrent = Boolean(data.isCurrent);
    const startDate = new Date(data.startDate);
    const endDate = isCurrent ? null : (data.endDate ? new Date(data.endDate) : null);

    return await prisma.workExperience.create({
      data: {
        studentId,
        companyName: data.companyName,
        companySector: data.companySector,
        jobTitle: data.jobTitle,
        jobLocation: data.jobLocation,
        positionType: data.positionType,
        jobFunction: data.jobFunction,
        tags: Array.isArray(data.tags) ? data.tags : [],
        startDate,
        endDate,
        isCurrent,
        salaryStipendRange: data.salaryStipendRange,
        description: data.description || null
      }
    });
  }

  /**
   * Update an existing work experience record, verifying student ownership.
   */
  async updateWorkExperience(id, studentId, data) {
    if (!studentId) {
      throw ApiError.notFound("Student profile not linked to this account", "STUDENT_PROFILE_MISSING");
    }

    const existing = await prisma.workExperience.findUnique({
      where: { id }
    });

    if (!existing) {
      throw ApiError.notFound("Work experience record not found", "EXPERIENCE_NOT_FOUND");
    }

    if (existing.studentId !== studentId) {
      throw ApiError.forbidden("You can only modify your own experience records", "FORBIDDEN");
    }

    const effectiveIsCurrent = data.isCurrent !== undefined
      ? Boolean(data.isCurrent)
      : existing.isCurrent;

    const updateData = {};
    if (data.companyName !== undefined) updateData.companyName = data.companyName;
    if (data.companySector !== undefined) updateData.companySector = data.companySector;
    if (data.jobTitle !== undefined) updateData.jobTitle = data.jobTitle;
    if (data.jobLocation !== undefined) updateData.jobLocation = data.jobLocation;
    if (data.positionType !== undefined) updateData.positionType = data.positionType;
    if (data.jobFunction !== undefined) updateData.jobFunction = data.jobFunction;
    if (data.tags !== undefined) updateData.tags = Array.isArray(data.tags) ? data.tags : [];
    if (data.startDate !== undefined) updateData.startDate = new Date(data.startDate);

    if (effectiveIsCurrent) {
      updateData.isCurrent = true;
      updateData.endDate = null;
    } else {
      if (data.isCurrent !== undefined) updateData.isCurrent = false;
      if (data.endDate !== undefined) {
        updateData.endDate = data.endDate ? new Date(data.endDate) : null;
      }
    }

    if (data.salaryStipendRange !== undefined) updateData.salaryStipendRange = data.salaryStipendRange;
    if (data.description !== undefined) updateData.description = data.description;

    return await prisma.workExperience.update({
      where: { id },
      data: updateData
    });
  }

  /**
   * Delete a work experience record, verifying student ownership.
   */
  async deleteWorkExperience(id, studentId) {
    if (!studentId) {
      throw ApiError.notFound("Student profile not linked to this account", "STUDENT_PROFILE_MISSING");
    }

    const existing = await prisma.workExperience.findUnique({
      where: { id }
    });

    if (!existing) {
      throw ApiError.notFound("Work experience record not found", "EXPERIENCE_NOT_FOUND");
    }

    if (existing.studentId !== studentId) {
      throw ApiError.forbidden("You can only delete your own experience records", "FORBIDDEN");
    }

    await prisma.workExperience.delete({
      where: { id }
    });

    return {
      id,
      message: "Experience record deleted successfully"
    };
  }
}

module.exports = new WorkExperienceService();
