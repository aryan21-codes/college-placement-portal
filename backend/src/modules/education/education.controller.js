const educationService = require("./education.service");
const ApiResponse = require("../../utils/ApiResponse");
const ApiError = require("../../utils/ApiError");
const asyncHandler = require("../../utils/asyncHandler");
const {
  validateCreateEducation,
  validateUpdateEducation,
  normalizeVerificationStatus,
  normalizeLockStatus
} = require("./education.validation");

/**
 * Create or upsert a new education record
 */
const createEducation = asyncHandler(async (req, res) => {
  const payload = {
    ...req.body,
    studentId: req.user.role === "STUDENT" ? req.user.studentId : req.body.studentId
  };

  const validation = validateCreateEducation(payload);
  if (!validation.isValid) {
    throw ApiError.badRequest("Validation failed", validation.errors, "VALIDATION_ERROR");
  }

  const education = await educationService.createEducation(validation.data, req.user);
  return ApiResponse.created(res, "Education record created successfully", education);
});

/**
 * Get all education records with optional filters
 */
const getEducations = asyncHandler(async (req, res) => {
  const educations = await educationService.getEducations(req.query, req.user);
  return ApiResponse.ok(res, "Education records retrieved successfully", educations);
});

/**
 * Get single education record by ID
 */
const getEducationById = asyncHandler(async (req, res) => {
  const education = await educationService.getEducationById(req.params.id, req.user);
  return ApiResponse.ok(res, "Education record retrieved successfully", education);
});

/**
 * Get all education records for a student
 */
const getEducationsByStudent = asyncHandler(async (req, res) => {
  const educations = await educationService.getEducationsByStudent(req.params.studentId, req.user);
  return ApiResponse.ok(res, "Student education records retrieved successfully", educations);
});

/**
 * Update an education record
 */
const updateEducation = asyncHandler(async (req, res) => {
  const validation = validateUpdateEducation(req.body);
  if (!validation.isValid) {
    throw ApiError.badRequest("Validation failed", validation.errors, "VALIDATION_ERROR");
  }

  const updated = await educationService.updateEducation(req.params.id, validation.data, req.user);
  return ApiResponse.ok(res, "Education record updated successfully", updated);
});

/**
 * Delete an education record
 */
const deleteEducation = asyncHandler(async (req, res) => {
  const result = await educationService.deleteEducation(req.params.id, req.user);
  return ApiResponse.ok(res, result.message, { educationId: result.educationId });
});

/**
 * Get education gaps for a student
 */
const getEducationGaps = asyncHandler(async (req, res) => {
  const gaps = await educationService.calculateEducationGaps(req.params.studentId, req.user);
  return ApiResponse.ok(res, "Education gaps calculated successfully", gaps);
});

/**
 * Update verification status (FPC / ADMIN only)
 */
const verifyEducation = asyncHandler(async (req, res) => {
  const rawStatus = req.body.status !== undefined ? req.body.status : req.body.verificationStatus;
  if (rawStatus === undefined || rawStatus === null || rawStatus === "") {
    throw ApiError.badRequest("Verification status is required", null, "MISSING_VERIFICATION_STATUS");
  }
  const status = normalizeVerificationStatus(rawStatus);
  const remarks = req.body.remarks || req.body.verificationRemarks || null;
  const result = await educationService.updateVerificationStatus(req.params.id, status ?? rawStatus, remarks, req.user);
  return ApiResponse.ok(res, `Education status updated to ${status}`, result);
});

/**
 * Update lock status (FPC / ADMIN only)
 */
const lockEducation = asyncHandler(async (req, res) => {
  const rawStatus = req.body.status !== undefined ? req.body.status : (req.body.lockStatus !== undefined ? req.body.lockStatus : req.body.isLocked);
  if (rawStatus === undefined || rawStatus === null || rawStatus === "") {
    throw ApiError.badRequest("Lock status is required", null, "MISSING_LOCK_STATUS");
  }
  const status = normalizeLockStatus(rawStatus);
  const remarks = req.body.remarks || null;
  const result = await educationService.updateLockStatus(req.params.id, status ?? rawStatus, req.user, remarks);
  return ApiResponse.ok(res, `Education lock status updated to ${status}`, result);
});

module.exports = {
  createEducation,
  getEducations,
  getEducationById,
  getEducationsByStudent,
  updateEducation,
  deleteEducation,
  getEducationGaps,
  verifyEducation,
  lockEducation
};
