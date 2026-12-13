const defaultPrisma = require("../../config/prisma");
const ApiError = require("../../utils/ApiError");

/**
 * List all available placement drives with company details and application status for students.
 */
async function listAvailableDrives(actor, prisma = defaultPrisma) {
    const whereClause = {
      status: { not: "Draft" }
    };
    const drives = await prisma.placementDrive.findMany({
      where: whereClause,
      include: {
        company: true,
        attachments: {
          select: {
            id: true,
            fileName: true,
            fileType: true,
            fileSize: true,
            uploadedAt: true
          }
        }
      },
      orderBy: {
        deadline: "asc"
      }
    });

  const studentId = actor?.studentId || actor?.student?.id;
  if (!studentId) {
    return drives.map((drive) => ({
      ...drive,
      hasApplied: false,
      applicationStatus: null
    }));
  }

  const studentApplications = await prisma.application.findMany({
    where: { studentId },
    select: { driveId: true, status: true, id: true }
  });

  const appMap = new Map(studentApplications.map((app) => [app.driveId, app]));

  return drives.map((drive) => {
    const app = appMap.get(drive.id);
    return {
      ...drive,
      hasApplied: Boolean(app),
      applicationId: app?.id ?? null,
      applicationStatus: app?.status ?? null
    };
  });
}

/**
 * Apply to a placement drive.
 * Validates drive existence, deadline, CGPA eligibility, and duplicate applications.
 */
async function applyToDrive(actor, driveId, prisma = defaultPrisma) {
  const studentId = actor?.studentId || actor?.student?.id;
  if (!studentId || actor?.role !== "STUDENT") {
    throw ApiError.forbidden("Only students can apply to placement drives", "STUDENT_REQUIRED");
  }

  const drive = await prisma.placementDrive.findUnique({
    where: { id: driveId },
    include: { company: true }
  });

  if (!drive) {
    throw ApiError.notFound("Placement drive not found", "DRIVE_NOT_FOUND");
  }

  if (drive.status && drive.status.toLowerCase() === "draft") {
    throw ApiError.badRequest("This job post is still a draft and not open for applications", null, "DRIVE_NOT_OPEN");
  }

  const now = new Date();
  if (drive.deadline && now > drive.deadline) {
    throw ApiError.badRequest("Application deadline has passed", null, "DEADLINE_PASSED");
  }

  const student = await prisma.student.findUnique({
    where: { id: studentId }
  });

  if (!student) {
    throw ApiError.notFound("Student record not found", "STUDENT_NOT_FOUND");
  }

  if (drive.minCGPA > 0) {
    if (student.cgpa === null || student.cgpa === undefined) {
      throw ApiError.badRequest(
        "Student CGPA is required to evaluate eligibility for this drive",
        null,
        "CGPA_REQUIRED"
      );
    }

    if (student.cgpa < drive.minCGPA) {
      throw ApiError.badRequest(
        `Student CGPA (${student.cgpa}) does not meet the minimum requirement of ${drive.minCGPA}`,
        null,
        "INELIGIBLE_CGPA"
      );
    }
  }

  const existingApp = await prisma.application.findUnique({
    where: {
      studentId_driveId: {
        studentId,
        driveId
      }
    }
  });

  if (existingApp) {
    throw ApiError.conflict("You have already applied to this placement drive", "DUPLICATE_APPLICATION");
  }

  try {
    const application = await prisma.application.create({
      data: {
        studentId,
        driveId,
        status: "APPLIED",
        currentStage: 0,
        appliedAt: now
      },
      include: {
        drive: {
          include: {
            company: true
          }
        }
      }
    });

    return application;
  } catch (err) {
    if (err?.code === "P2002") {
      throw ApiError.conflict("You have already applied to this placement drive", "DUPLICATE_APPLICATION");
    }
    throw err;
  }
}

/**
 * Get all placement applications submitted by the authenticated student.
 */
async function getMyApplications(actor, prisma = defaultPrisma) {
  const studentId = actor?.studentId || actor?.student?.id;
  if (!studentId || actor?.role !== "STUDENT") {
    throw ApiError.forbidden("Only students can view their applications", "STUDENT_REQUIRED");
  }

  const applications = await prisma.application.findMany({
    where: { studentId },
    include: {
      drive: {
        include: {
          company: true
        }
      }
    },
    orderBy: {
      appliedAt: "desc"
    }
  });

  return applications;
}

/**
 * Withdraw an active application (student-only), enforcing drive.allowWithdrawalInProcess
 * when the drive is already In Process or Closed/Completed.
 */
async function withdrawApplication(actor, applicationId, prisma = defaultPrisma) {
  const studentId = actor?.studentId || actor?.student?.id;
  if (!studentId || actor?.role !== "STUDENT") {
    throw ApiError.forbidden("Only students can withdraw their applications", "STUDENT_REQUIRED");
  }

  const application = await prisma.application.findUnique({
    where: { id: applicationId },
    include: { drive: true }
  });

  if (!application || application.studentId !== studentId) {
    throw ApiError.notFound("Application not found", "APPLICATION_NOT_FOUND");
  }

  if (application.status === "WITHDRAWN") {
    throw ApiError.badRequest("Application is already withdrawn", null, "ALREADY_WITHDRAWN");
  }

  if (application.status === "SELECTED") {
    throw ApiError.badRequest("Cannot withdraw a selected application", null, "WITHDRAWAL_NOT_ALLOWED");
  }

  const driveStatus = String(application.drive?.status || "").toLowerCase();
  const isInProcessOrLater =
    driveStatus.includes("in process") ||
    driveStatus.includes("closed") ||
    driveStatus.includes("completed");

  if (isInProcessOrLater && !application.drive?.allowWithdrawalInProcess) {
    throw ApiError.badRequest(
      "Withdrawal is not allowed once the job profile is in process",
      null,
      "WITHDRAWAL_NOT_ALLOWED"
    );
  }

  return prisma.application.update({
    where: { id: applicationId },
    data: { status: "WITHDRAWN" }
  });
}

module.exports = {
  listAvailableDrives,
  applyToDrive,
  getMyApplications,
  withdrawApplication
};
