const semesterService = require("./semester.service");
const ApiResponse = require("../../utils/ApiResponse");
const ApiError = require("../../utils/ApiError");
const asyncHandler = require("../../utils/asyncHandler");
const {
  validateCreateSemesterResult,
  validateUpdateSemesterResult,
  validateBulkSemesterResults
} = require("./semester.validation");

/**
 * Create or upsert a single semester result
 */
const createSemesterResult = asyncHandler(async (req, res) => {
  const validation = validateCreateSemesterResult(req.body);
  if (!validation.isValid) {
    throw ApiError.badRequest("Validation failed", validation.errors, "VALIDATION_ERROR");
  }

  const result = await semesterService.createSemesterResult(validation.data, req.user);
  return ApiResponse.created(res, "Semester result created successfully", result);
});

/**
 * Bulk create or update semester results for an education record
 */
const bulkUpsertSemesterResults = asyncHandler(async (req, res) => {
  const validation = validateBulkSemesterResults(req.body);
  if (!validation.isValid) {
    throw ApiError.badRequest("Validation failed", validation.errors, "VALIDATION_ERROR");
  }

  const educationId = validation.educationId || validation.data[0].educationId;
  const results = await semesterService.bulkCreateOrUpdateSemesterResults(
    educationId,
    validation.data,
    req.user
  );

  return ApiResponse.created(res, "Semester results updated successfully", results, {
    educationId,
    count: results.length
  });
});

/**
 * Get all semester results for an education record
 */
const getSemesterResultsByEducation = asyncHandler(async (req, res) => {
  const results = await semesterService.getSemesterResultsByEducation(req.params.educationId, req.user);
  return ApiResponse.ok(res, "Semester results retrieved successfully", results);
});

/**
 * Get single semester result by ID
 */
const getSemesterResultById = asyncHandler(async (req, res) => {
  const result = await semesterService.getSemesterResultById(req.params.id, req.user);
  return ApiResponse.ok(res, "Semester result retrieved successfully", result);
});

/**
 * Update a semester result
 */
const updateSemesterResult = asyncHandler(async (req, res) => {
  const validation = validateUpdateSemesterResult(req.body);
  if (!validation.isValid) {
    throw ApiError.badRequest("Validation failed", validation.errors, "VALIDATION_ERROR");
  }

  const updated = await semesterService.updateSemesterResult(req.params.id, validation.data, req.user);
  return ApiResponse.ok(res, "Semester result updated successfully", updated);
});

/**
 * Delete a semester result
 */
const deleteSemesterResult = asyncHandler(async (req, res) => {
  const result = await semesterService.deleteSemesterResult(req.params.id, req.user);
  return ApiResponse.ok(res, result.message, { semesterResultId: result.semesterResultId });
});

module.exports = {
  createSemesterResult,
  bulkUpsertSemesterResults,
  getSemesterResultsByEducation,
  getSemesterResultById,
  updateSemesterResult,
  deleteSemesterResult
};
