const prisma = require("../../config/prisma");

class SemesterService {
  /**
   * Synchronizes parent education record's CGPA and percentage based on latest semester result.
   * If all semester results are deleted, resets CGPA and percentage to null.
   * Percentage formula: percentage = Number((cgpa * 10).toFixed(2))
   */
  async syncParentEducationCgpa(educationId, tx = prisma) {
    const semesters = await tx.semesterResult.findMany({
      where: { educationId },
      orderBy: { semester: "desc" }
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

    // Sort by semester descending to get the latest semester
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
   * Create or upsert a single semester result
   */
  async createSemesterResult(data) {
    // Verify education exists and check lock status
    const education = await prisma.education.findUnique({
      where: { id: data.educationId }
    });

    if (!education) {
      const error = new Error("Associated education record not found");
      error.statusCode = 404;
      throw error;
    }

    if (education.lockStatus === "LOCKED") {
      const error = new Error("Cannot add semester result: Education profile is locked");
      error.statusCode = 403;
      throw error;
    }

    const result = await prisma.semesterResult.upsert({
      where: {
        educationId_semester: {
          educationId: data.educationId,
          semester: data.semester
        }
      },
      update: {
        sgpa: data.sgpa,
        cgpa: data.cgpa,
        ongoingBacklogs: data.ongoingBacklogs,
        totalBacklogs: data.totalBacklogs
      },
      create: {
        educationId: data.educationId,
        semester: data.semester,
        sgpa: data.sgpa,
        cgpa: data.cgpa,
        ongoingBacklogs: data.ongoingBacklogs,
        totalBacklogs: data.totalBacklogs
      },
      include: {
        documents: true
      }
    });

    await this.syncParentEducationCgpa(data.educationId);
    return result;
  }

  /**
   * Bulk create or update semester results for an education record
   * Executes within a database transaction ($transaction)
   */
  async bulkCreateOrUpdateSemesterResults(educationId, items) {
    const education = await prisma.education.findUnique({
      where: { id: educationId }
    });

    if (!education) {
      const error = new Error("Associated education record not found");
      error.statusCode = 404;
      throw error;
    }

    if (education.lockStatus === "LOCKED") {
      const error = new Error("Cannot modify semester results: Education profile is locked");
      error.statusCode = 403;
      throw error;
    }

    // Execute the batch upsert and CGPA sync within a transaction
    const results = await prisma.$transaction(async (tx) => {
      const upserted = [];
      for (const item of items) {
        const res = await tx.semesterResult.upsert({
          where: {
            educationId_semester: {
              educationId,
              semester: item.semester
            }
          },
          update: {
            sgpa: item.sgpa,
            cgpa: item.cgpa,
            ongoingBacklogs: item.ongoingBacklogs,
            totalBacklogs: item.totalBacklogs
          },
          create: {
            educationId,
            semester: item.semester,
            sgpa: item.sgpa,
            cgpa: item.cgpa,
            ongoingBacklogs: item.ongoingBacklogs,
            totalBacklogs: item.totalBacklogs
          },
          include: {
            documents: true
          }
        });
        upserted.push(res);
      }

      await this.syncParentEducationCgpa(educationId, tx);
      return upserted;
    });

    return results;
  }

  /**
   * Get all semester results for an education record
   */
  async getSemesterResultsByEducation(educationId) {
    return await prisma.semesterResult.findMany({
      where: { educationId },
      include: {
        documents: true
      },
      orderBy: { semester: "asc" }
    });
  }

  /**
   * Get single semester result by ID
   */
  async getSemesterResultById(id) {
    return await prisma.semesterResult.findUnique({
      where: { id },
      include: {
        education: true,
        documents: true
      }
    });
  }

  /**
   * Update a semester result
   * Preserves omitted backlogs and recalculates parent education CGPA
   */
  async updateSemesterResult(id, data) {
    const existing = await prisma.semesterResult.findUnique({
      where: { id },
      include: { education: true }
    });

    if (!existing) {
      const error = new Error("Semester result not found");
      error.statusCode = 404;
      throw error;
    }

    if (existing.education && existing.education.lockStatus === "LOCKED") {
      const error = new Error("Cannot update semester result: Education profile is locked");
      error.statusCode = 403;
      throw error;
    }

    const updatePayload = {};
    if (data.semester !== undefined) updatePayload.semester = data.semester;
    if (data.sgpa !== undefined) updatePayload.sgpa = data.sgpa;
    if (data.cgpa !== undefined) updatePayload.cgpa = data.cgpa;
    if (data.ongoingBacklogs !== undefined) updatePayload.ongoingBacklogs = data.ongoingBacklogs;
    if (data.totalBacklogs !== undefined) updatePayload.totalBacklogs = data.totalBacklogs;

    const updated = await prisma.semesterResult.update({
      where: { id },
      data: updatePayload,
      include: {
        documents: true
      }
    });

    const targetEducationId = existing.educationId || (existing.education && existing.education.id);
    if (targetEducationId) {
      await this.syncParentEducationCgpa(targetEducationId);
    }

    return updated;
  }

  /**
   * Delete a semester result
   * Recalculates parent education CGPA, resetting to null if empty
   */
  async deleteSemesterResult(id) {
    const existing = await prisma.semesterResult.findUnique({
      where: { id },
      include: { education: true }
    });

    if (!existing) {
      const error = new Error("Semester result not found");
      error.statusCode = 404;
      throw error;
    }

    if (existing.education && existing.education.lockStatus === "LOCKED") {
      const error = new Error("Cannot delete semester result: Education profile is locked");
      error.statusCode = 403;
      throw error;
    }

    const targetEducationId = existing.educationId || (existing.education && existing.education.id);

    const deleted = await prisma.semesterResult.delete({
      where: { id }
    });

    if (targetEducationId) {
      await this.syncParentEducationCgpa(targetEducationId);
    }

    return deleted;
  }
}

module.exports = new SemesterService();
