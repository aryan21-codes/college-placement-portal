const prisma = require("../../config/prisma");
const ApiError = require("../../utils/ApiError");
const { assertCollegeAccess } = require("../../middleware/role.middleware");
const { formatSemesterResponse } = require("./semester.validation");

const NON_SEMESTER_EDUCATION_TYPES = new Set(["CLASS_10", "CLASS_12"]);

/**
 * Builds Prisma upsert create/update payloads without clobbering omitted fields on update.
 */
function buildSemesterUpsertPayloads(educationId, semesterNumber, input = {}) {
  const create = {
    educationId,
    semesterNumber,
    sgpa: input.sgpa !== undefined ? input.sgpa : null,
    cgpa: input.cgpa !== undefined ? input.cgpa : null,
    ongoingBacklogs: input.ongoingBacklogs !== undefined ? input.ongoingBacklogs : 0,
    totalBacklogs: input.totalBacklogs !== undefined ? input.totalBacklogs : 0
  };

  const update = {};
  if (input.sgpa !== undefined) update.sgpa = input.sgpa;
  if (input.cgpa !== undefined) update.cgpa = input.cgpa;
  if (input.ongoingBacklogs !== undefined) update.ongoingBacklogs = input.ongoingBacklogs;
  if (input.totalBacklogs !== undefined) update.totalBacklogs = input.totalBacklogs;

  return { create, update };
}

class SemesterService {
  /**
   * Synchronizes parent education record's CGPA and percentage based on latest semester result.
   * If all semester results are deleted, resets CGPA and percentage to null.
   */
  async syncParentEducationCgpa(educationId, tx = prisma) {
    const semesters = await tx.semesterResult.findMany({
      where: { educationId },
      orderBy: { semesterNumber: "desc" }
    });

    if (!semesters || semesters.length === 0) {
      await tx.education.update({
        where: { id: educationId },
        data: {
          cgpa: null,
          percentage: null
        }
      });
      return { cgpa: null, percentage: null };
    }

    const latest = semesters[0];
    const newCgpa = latest.cgpa !== null && latest.cgpa !== undefined ? Number(latest.cgpa) : null;
    const newPercentage = newCgpa !== null ? Number((newCgpa * 10).toFixed(2)) : null;

    await tx.education.update({
      where: { id: educationId },
      data: {
        cgpa: newCgpa,
        percentage: newPercentage
      }
    });

    return { cgpa: newCgpa, percentage: newPercentage };
  }

  /**
   * Ensures semester results belong to an undergraduate/degree/diploma education record.
   */
  assertSupportsSemesterResults(education) {
    if (education?.type && NON_SEMESTER_EDUCATION_TYPES.has(education.type)) {
      throw ApiError.badRequest(
        `Semester results are not supported for ${education.type} education records. Attach them to UNDERGRADUATE, POSTGRADUATE, or DIPLOMA records.`,
        null,
        "INVALID_EDUCATION_TYPE"
      );
    }
  }

  /**
   * Verifies education exists, actor has permission, and lock status if mutating.
   */
  async assertEducationAccess(educationId, actor, { checkLock = false, requireMutate = false } = {}) {
    if (!actor) {
      throw ApiError.unauthorized("Authentication required", "UNAUTHORIZED");
    }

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
      if (checkLock && (education.isLocked || education.verificationStatus === "VERIFIED")) {
        throw ApiError.forbidden(
          "Cannot modify semester results: Education profile is verified or locked.",
          "EDUCATION_LOCKED"
        );
      }
    } else {
      if (requireMutate && actor.role === "FPC") {
        throw ApiError.forbidden("FPC users cannot modify student semester results", "FORBIDDEN");
      }
      assertCollegeAccess(actor, education.student?.collegeId);
    }

    return education;
  }

  /**
   * Create or upsert a single semester result
   */
  async createSemesterResult(data, actor) {
    const education = await this.assertEducationAccess(data.educationId, actor, {
      checkLock: false,
      requireMutate: true
    });
    this.assertSupportsSemesterResults(education);
    if (actor.role === "STUDENT" && (education.isLocked || education.verificationStatus === "VERIFIED")) {
      throw ApiError.forbidden(
        "Cannot modify semester results: Education profile is verified or locked.",
        "EDUCATION_LOCKED"
      );
    }

    const semesterNumber = Number(data.semesterNumber ?? data.semester);
    const { create, update } = buildSemesterUpsertPayloads(data.educationId, semesterNumber, data);

    const runUpsert = async (tx) => {
      const result = await tx.semesterResult.upsert({
        where: {
          educationId_semesterNumber: {
            educationId: data.educationId,
            semesterNumber
          }
        },
        update,
        create,
        include: {
          documents: true
        }
      });

      await this.syncParentEducationCgpa(data.educationId, tx);
      return result;
    };

    const result =
      typeof prisma.$transaction === "function"
        ? await prisma.$transaction(async (tx) => runUpsert(tx))
        : await runUpsert(prisma);

    return formatSemesterResponse(result);
  }

  /**
   * Bulk create or update semester results for an education record atomically
   */
  async bulkCreateOrUpdateSemesterResults(educationId, items, actor) {
    const education = await this.assertEducationAccess(educationId, actor, {
      checkLock: false,
      requireMutate: true
    });
    this.assertSupportsSemesterResults(education);
    if (actor.role === "STUDENT" && (education.isLocked || education.verificationStatus === "VERIFIED")) {
      throw ApiError.forbidden(
        "Cannot modify semester results: Education profile is verified or locked.",
        "EDUCATION_LOCKED"
      );
    }

    const runBulk = async (tx) => {
      const results = [];
      for (const item of items) {
        const semesterNumber = Number(item.semesterNumber ?? item.semester);
        const { create, update } = buildSemesterUpsertPayloads(educationId, semesterNumber, item);
        const res = await tx.semesterResult.upsert({
          where: {
            educationId_semesterNumber: {
              educationId,
              semesterNumber
            }
          },
          update,
          create,
          include: {
            documents: true
          }
        });
        results.push(res);
      }

      await this.syncParentEducationCgpa(educationId, tx);
      return results;
    };

    const results =
      typeof prisma.$transaction === "function"
        ? await prisma.$transaction(async (tx) => runBulk(tx))
        : await runBulk(prisma);

    return results.map(formatSemesterResponse);
  }

  /**
   * Get all semester results for an education record
   */
  async getSemesterResultsByEducation(educationId, actor) {
    await this.assertEducationAccess(educationId, actor, { checkLock: false });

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
    if (!actor) {
      throw ApiError.unauthorized("Authentication required", "UNAUTHORIZED");
    }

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
   * Update a semester result (preserves omitted backlogs and recalculates parent CGPA)
   */
  async updateSemesterResult(id, data, actor) {
    if (!actor) {
      throw ApiError.unauthorized("Authentication required", "UNAUTHORIZED");
    }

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
      if (existing.education.isLocked || existing.education.verificationStatus === "VERIFIED") {
        throw ApiError.forbidden(
          "Cannot update semester result: Education profile is verified or locked.",
          "EDUCATION_LOCKED"
        );
      }
    } else if (actor.role === "FPC") {
      throw ApiError.forbidden("FPC users cannot modify student semester results", "FORBIDDEN");
    } else {
      assertCollegeAccess(actor, existing.education.student?.collegeId);
    }

    const updatePayload = {};
    if (data.semesterNumber !== undefined || data.semester !== undefined) {
      updatePayload.semesterNumber = Number(data.semesterNumber ?? data.semester);
    }
    if (data.sgpa !== undefined) updatePayload.sgpa = data.sgpa === null ? null : Number(data.sgpa);
    if (data.cgpa !== undefined) updatePayload.cgpa = data.cgpa === null ? null : Number(data.cgpa);
    if (data.ongoingBacklogs !== undefined) updatePayload.ongoingBacklogs = Number(data.ongoingBacklogs);
    if (data.totalBacklogs !== undefined) updatePayload.totalBacklogs = Number(data.totalBacklogs);

    const targetEducationId = existing.educationId || existing.education?.id;

    const runUpdate = async (tx) => {
      const updated = await tx.semesterResult.update({
        where: { id },
        data: updatePayload,
        include: {
          documents: true
        }
      });

      if (targetEducationId) {
        await this.syncParentEducationCgpa(targetEducationId, tx);
      }

      return updated;
    };

    const updated =
      typeof prisma.$transaction === "function"
        ? await prisma.$transaction(async (tx) => runUpdate(tx))
        : await runUpdate(prisma);

    return formatSemesterResponse(updated);
  }

  /**
   * Delete a semester result and recalculate parent education CGPA
   */
  async deleteSemesterResult(id, actor) {
    if (!actor) {
      throw ApiError.unauthorized("Authentication required", "UNAUTHORIZED");
    }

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
      if (existing.education.isLocked || existing.education.verificationStatus === "VERIFIED") {
        throw ApiError.forbidden(
          "Cannot delete semester result: Education profile is verified or locked.",
          "EDUCATION_LOCKED"
        );
      }
    } else if (actor.role === "FPC") {
      throw ApiError.forbidden("FPC users cannot modify student semester results", "FORBIDDEN");
    } else {
      assertCollegeAccess(actor, existing.education.student?.collegeId);
    }

    const targetEducationId = existing.educationId || existing.education?.id;

    const runDelete = async (tx) => {
      await tx.semesterResult.delete({
        where: { id }
      });

      if (targetEducationId) {
        await this.syncParentEducationCgpa(targetEducationId, tx);
      }
    };

    if (typeof prisma.$transaction === "function") {
      await prisma.$transaction(async (tx) => runDelete(tx));
    } else {
      await runDelete(prisma);
    }

    return {
      message: "Semester result deleted successfully",
      semesterResultId: id
    };
  }
}

module.exports = new SemesterService();
