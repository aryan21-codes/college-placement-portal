const prisma = require("../config/prisma");
const ApiResponse = require("../utils/ApiResponse");
const asyncHandler = require("../utils/asyncHandler");

exports.getPlacementStats = asyncHandler(async (_req, res) => {
  const totalStudents = await prisma.student.count();

  const placedStudents = await prisma.application.findMany({
    where: {
      status: "SELECTED"
    },
    select: {
      studentId: true
    },
    distinct: ["studentId"]
  });

  const totalCompanies = await prisma.company.count();

  const selectedApplications = await prisma.application.findMany({
    where: {
      status: "SELECTED"
    },
    include: {
      drive: true
    }
  });

  const packages = selectedApplications
    .map((application) => application.drive?.packageLPA)
    .filter((pkg) => typeof pkg === "number");

  const highestPackage = packages.length ? Math.max(...packages) : 0;

  const averagePackage = packages.length
    ? packages.reduce((sum, value) => sum + value, 0) / packages.length
    : 0;

  const stats = {
    totalStudents,
    placedStudents: placedStudents.length,
    placementPercentage: totalStudents
      ? Number(((placedStudents.length / totalStudents) * 100).toFixed(2))
      : 0,
    totalCompanies,
    highestPackage,
    averagePackage: Number(averagePackage.toFixed(2))
  };

  return ApiResponse.ok(res, "Placement statistics retrieved successfully", stats);
});
