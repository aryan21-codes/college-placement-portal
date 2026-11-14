const prisma = require("../../config/prisma");
const ApiError = require("../../utils/ApiError");
const { assertCollegeAccess } = require("../../middleware/role.middleware");
const { formatSemesterResponse } = require("./semester.validation");

class SemesterService {
  /**
   * Helper to verify education exists and actor has permission
   */
  async assertEducationAccess(educationId, actor, checkLock = false) {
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
        throw ApiError.forbidden("You do not have permission to access this education record", "FORBIDDEN");
      }
      if (checkLock && education.verificationStatus === "VERIFIED") {
        throw ApiError.forbidden(
          "Cannot modify semester results: Education profile is verified and locked.",
          "EDUCATION_LOCKED"
        );
      }
    } else {
      assertCollegeAccess(actor, education.student?.collegeId);
    }

    return education;
  }

  /**
   * Create or upsert a single semester result
   */
  async createSemesterResult(data, actor) {
    const education = await this.assertEducationAccess(data.educationId, actor, true);

    const semesterNumber = Number(data.semesterNumber || data.semester);

    const result = await prisma.semesterResult.upsert({
      where: {
        educationId_semesterNumber: {
          educationId: data.educationId,
          semesterNumber
        }
      },
      update: {
        sgpa: data.sgpa !== undefined ? data.sgpa : null,
        cgpa: data.cgpa !== undefined ? data.cgpa : null,
        ongoingBacklogs: data.ongoingBacklogs || 0,
        totalBacklogs: data.totalBacklogs || 0
      },
      create: {
        educationId: data.educationId,
        semesterNumber,
        sgpa: data.sgpa !== undefined ? data.sgpa : null,
        cgpa: data.cgpa !== undefined ? data.cgpa : null,
        ongoingBacklogs: data.ongoingBacklogs || 0,
        totalBacklogs: data.totalBacklogs || 0
      },
      include: {
        documents: true
      }
    });

    // Update parent education CGPA to latest semester if applicable
    if (data.cgpa !== undefined && data.cgpa !== null) {
      await prisma.education.update({
        where: { id: data.educationId },
        data: {
          cgpa: data.cgpa,
          percentage: Number((data.cgpa * 10).toFixed(2))
        }
      });
    }

    return formatSemesterResponse(result);
  }

  /**
   * Bulk create or update semester results for an education record
   */
  async bulkCreateOrUpdateSemesterResults(educationId, items, actor) {
    await this.assertEducationAccess(educationId, actor, true);

    const operations = items.map((item) => {
      const semesterNumber = Number(item.semesterNumber || item.semester);
      return prisma.semesterResult.upsert({
        where: {
          educationId_semesterNumber: {
            educationId,
            semesterNumber
          }
        },
        update: {
          sgpa: item.sgpa !== undefined ? item.sgpa : null,
          cgpa: item.cgpa !== undefined ? item.cgpa : null,
          ongoingBacklogs: item.ongoingBacklogs || 0,
          totalBacklogs: item.totalBacklogs || 0
        },
        create: {
          educationId,
          semesterNumber,
          sgpa: item.sgpa !== undefined ? item.sgpa : null,
          cgpa: item.cgpa !== undefined ? item.cgpa : null,
          ongoingBacklogs: item.ongoingBacklogs || 0,
          totalBacklogs: item.totalBacklogs || 0
        },
        include: {
          documents: true
        }
      });
    });

    const results = await prisma.$transaction(operations);

    // Update parent education's CGPA to latest semester's CGPA if applicable
    const sorted = [...results].sort((a, b) => b.semesterNumber - a.semesterNumber);
    if (sorted.length > 0 && sorted[0].cgpa !== null && sorted[0].cgpa !== undefined) {
      await prisma.education.update({
        where: { id: educationId },
        data: {
          cgpa: sorted[0].cgpa,
          percentage: Number((sorted[0].cgpa * 10).toFixed(2))
        }
      });
    }

    return results.map(formatSemesterResponse);
  }

  /**
   * Get all semester results for an education record
   */
  async getSemesterResultsByEducation(educationId, actor) {
    await this.assertEducationAccess(educationId, actor, false);

    const results = await prisma.semesterResult.findMany({
      where: { educationId },
      include: {
        documents: true
      },
      orderBy: { semesterNumber: "asc" }
    });

    return results.map(formatSemesterResponse);
  }

  /**
   * Get single semester result by ID
   */
  async getSemesterResultById(id, actor) {
    const result = await prisma.semesterResult.findUnique({
      where: { id },
      include: {
        education: {
          include: {
            student: { select: { id: true, userId: true, collegeId: true } }
          }
        },
        documents: true
      }
    });

    if (!result) {
      throw ApiError.notFound("Semester result not found", "SEMESTER_RESULT_NOT_FOUND");
    }

    if (actor.role === "STUDENT") {
      if (result.education.studentId !== actor.studentId) {
        throw ApiError.forbidden("You do not have permission to view this semester result", "FORBIDDEN");
      }
    } else {
      assertCollegeAccess(actor, result.education.student?.collegeId);
    }

    return formatSemesterResponse(result);
  }

  /**
   * Update a semester result
   */
  async updateSemesterResult(id, data, actor) {
    const existing = await prisma.semesterResult.findUnique({
      where: { id },
      include: {
        education: {
          include: {
            student: { select: { id: true, userId: true, collegeId: true } }
          }
        }
      }
    });

    if (!existing) {
      throw ApiError.notFound("Semester result not found", "SEMESTER_RESULT_NOT_FOUND");
    }

    if (actor.role === "STUDENT") {
      if (existing.education.studentId !== actor.studentId) {
        throw ApiError.forbidden("You do not have permission to update this semester result", "FORBIDDEN");
      }
      if (existing.education.verificationStatus === "VERIFIED") {
        throw ApiError.forbidden(
          "Cannot update semester result: Education profile is verified and locked.",
          "EDUCATION_LOCKED"
        );
      }
    } else {
      assertCollegeAccess(actor, existing.education.student?.collegeId);
    }

    const updatePayload = {};
    if (data.semesterNumber !== undefined || data.semester !== undefined) {
      updatePayload.semesterNumber = Number(data.semesterNumber || data.semester);
    }
    if (data.sgpa !== undefined) updatePayload.sgpa = Number(data.sgpa);
    if (data.cgpa !== undefined) updatePayload.cgpa = Number(data.cgpa);
    if (data.ongoingBacklogs !== undefined) updatePayload.ongoingBacklogs = Number(data.ongoingBacklogs);
    if (data.totalBacklogs !== undefined) updatePayload.totalBacklogs = Number(data.totalBacklogs);

    const updated = await prisma.semesterResult.update({
      where: { id },
      data: updatePayload,
      include: {
        documents: true
      }
    });

    return formatSemesterResponse(updated);
  }

  /**
   * Delete a semester result
   */
  async deleteSemesterResult(id, actor) {
    const existing = await prisma.semesterResult.findUnique({
      where: { id },
      include: {
        education: {
          include: {
            student: { select: { id: true, userId: true, collegeId: true } }
          }
        }
      }
    });

    if (!existing) {
      throw ApiError.notFound("Semester result not found", "SEMESTER_RESULT_NOT_FOUND");
    }

    if (actor.role === "STUDENT") {
      if (existing.education.studentId !== actor.studentId) {
        throw ApiError.forbidden("You do not have permission to delete this semester result", "FORBIDDEN");
      }
      if (existing.education.verificationStatus === "VERIFIED") {
        throw ApiError.forbidden(
          "Cannot delete semester result: Education profile is verified and locked.",
          "EDUCATION_LOCKED"
        );
      }
    } else {
      assertCollegeAccess(actor, existing.education.student?.collegeId);
    }

    await prisma.semesterResult.delete({
      where: { id }
    });

    return {
      message: "Semester result deleted successfully",
      semesterResultId: id
    };
  }
}

module.exports = new SemesterService();
