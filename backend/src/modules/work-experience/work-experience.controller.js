const ApiResponse = require("../../utils/ApiResponse");
const ApiError = require("../../utils/ApiError");
const asyncHandler = require("../../utils/asyncHandler");
const workExperienceService = require("./work-experience.service");
const {
  validateCreateWorkExperience,
  validateUpdateWorkExperience,
  formatWorkExperienceResponse
} = require("./work-experience.validation");

/**
 * GET / — Fetch all internship & work experience records for the logged-in student.
 */
const getExperiences = asyncHandler(async (req, res) => {
  const studentId = req.user?.studentId;
  if (!studentId) {
    throw ApiError.notFound("Student profile not linked to this account", "STUDENT_PROFILE_MISSING");
  }

  const records = await workExperienceService.listWorkExperiences(studentId);
  return ApiResponse.ok(
    res,
    "Work experience records fetched",
    records.map(formatWorkExperienceResponse)
  );
});

/**
 * GET /:id — Fetch a single experience record by ID (verifies ownership).
 */
const getExperienceById = asyncHandler(async (req, res) => {
  const studentId = req.user?.studentId;
  const record = await workExperienceService.getWorkExperienceById(req.params.id, studentId);
  return ApiResponse.ok(
    res,
    "Work experience record fetched",
    formatWorkExperienceResponse(record)
  );
});

/**
 * POST / — Create a new experience record with full payload validation.
 */
const createExperience = asyncHandler(async (req, res) => {
  const studentId = req.user?.studentId;
  if (!studentId) {
    throw ApiError.notFound("Student profile not linked to this account", "STUDENT_PROFILE_MISSING");
  }

  const validation = validateCreateWorkExperience(req.body);
  if (!validation.isValid) {
    throw ApiError.badRequest("Validation failed", validation.errors, "VALIDATION_ERROR");
  }

  const created = await workExperienceService.createWorkExperience(studentId, validation.data);
  return ApiResponse.created(
    res,
    "Work experience record created",
    formatWorkExperienceResponse(created)
  );
});

/**
 * PUT /:id and PATCH /:id — Update an existing experience record (verifies ownership and re-validates conditional end_date).
 */
const updateExperience = asyncHandler(async (req, res) => {
  const studentId = req.user?.studentId;

  // Retrieve existing record to validate partial updates against existing state
  const existing = await workExperienceService.getWorkExperienceById(req.params.id, studentId);

  const validation = validateUpdateWorkExperience(req.body, existing);
  if (!validation.isValid) {
    throw ApiError.badRequest("Validation failed", validation.errors, "VALIDATION_ERROR");
  }

  const updated = await workExperienceService.updateWorkExperience(
    req.params.id,
    studentId,
    validation.data
  );

  return ApiResponse.ok(
    res,
    "Work experience record updated",
    formatWorkExperienceResponse(updated)
  );
});

/**
 * DELETE /:id — Delete an experience record (verifies ownership).
 */
const deleteExperience = asyncHandler(async (req, res) => {
  const studentId = req.user?.studentId;
  const result = await workExperienceService.deleteWorkExperience(req.params.id, studentId);
  return ApiResponse.ok(res, "Work experience record deleted", result);
});

module.exports = {
  getExperiences,
  getExperienceById,
  createExperience,
  updateExperience,
  deleteExperience
};
