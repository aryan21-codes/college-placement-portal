const prisma = require("../config/prisma");
const ApiResponse = require("../utils/ApiResponse");
const ApiError = require("../utils/ApiError");
const asyncHandler = require("../utils/asyncHandler");

exports.getCompanies = asyncHandler(async (_req, res) => {
  const companies = await prisma.company.findMany({
    include: {
      drives: true
    }
  });

  return ApiResponse.ok(res, "Companies retrieved successfully", companies);
});

exports.getCompanyById = asyncHandler(async (req, res) => {
  const company = await prisma.company.findUnique({
    where: {
      id: req.params.id
    },
    include: {
      drives: true
    }
  });

  if (!company) {
    throw ApiError.notFound("Company not found", "COMPANY_NOT_FOUND");
  }

  return ApiResponse.ok(res, "Company retrieved successfully", company);
});
