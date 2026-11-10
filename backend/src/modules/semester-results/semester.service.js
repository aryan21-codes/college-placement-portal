const prisma = require("../../config/prisma");

class SemesterService {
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

    return await prisma.semesterResult.upsert({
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
  }

  /**
   * Bulk create or update semester results for an education record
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

    const operations = items.map((item) =>
      prisma.semesterResult.upsert({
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
      })
    );

    const results = await prisma.$transaction(operations);

    // Update parent education's CGPA to latest semester's CGPA if applicable
    const sorted = [...results].sort((a, b) => b.semester - a.semester);
    if (sorted.length > 0 && sorted[0].cgpa !== undefined) {
      await prisma.education.update({
        where: { id: educationId },
        data: {
          cgpa: sorted[0].cgpa,
          percentage: Number((sorted[0].cgpa * 10).toFixed(2))
        }
      });
    }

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

    return await prisma.semesterResult.update({
      where: { id },
      data: updatePayload,
      include: {
        documents: true
      }
    });
  }

  /**
   * Delete a semester result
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

    return await prisma.semesterResult.delete({
      where: { id }
    });
  }
}

module.exports = new SemesterService();

