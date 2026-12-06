const prisma = require("../../config/prisma");
const ApiResponse = require("../../utils/ApiResponse");
const asyncHandler = require("../../utils/asyncHandler");

const getHealth = asyncHandler(async (_req, res) => {
  return ApiResponse.ok(res, "Placement Portal Backend is running", {
    status: "OK",
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString()
  });
});

const getDatabaseHealth = asyncHandler(async (_req, res) => {
  await prisma.$queryRaw`SELECT 1`;
  const students = await prisma.student.count();

  return ApiResponse.ok(res, "Database connection is healthy", {
    database: "Connected",
    students
  });
});

module.exports = {
  getHealth,
  getDatabaseHealth
};
