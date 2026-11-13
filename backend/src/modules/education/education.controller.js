const educationService = require("./education.service");
const {
  validateCreateEducation,
  validateUpdateEducation,
  normalizeVerificationStatus,
  normalizeLockStatus
} = require("./education.validation");

/**
 * Create a new education record
 */
exports.createEducation = async (req, res) => {
  try {
    const validation = validateCreateEducation(req.body);
    if (!validation.isValid) {
      return res.status(400).json({
        message: "Validation failed",
        errors: validation.errors
      });
    }

    const education = await educationService.createEducation(validation.data);
    res.status(201).json(education);
  } catch (error) {
    console.error("Error creating education record:", error);
    res.status(500).json({
      message: "Error creating education record",
      error: error.message
    });
  }
};

/**
 * Get all education records with optional filters
 */
exports.getEducations = async (req, res) => {
  try {
    const educations = await educationService.getEducations(req.query);
    res.json(educations);
  } catch (error) {
    console.error("Error fetching education records:", error);
    res.status(500).json({
      message: "Error fetching education records",
      error: error.message
    });
  }
};

/**
 * Get single education record by ID
 */
exports.getEducationById = async (req, res) => {
  try {
    const education = await educationService.getEducationById(req.params.id);
    if (!education) {
      return res.status(404).json({
        message: "Education record not found"
      });
    }
    res.json(education);
  } catch (error) {
    console.error("Error fetching education record:", error);
    res.status(500).json({
      message: "Error fetching education record",
      error: error.message
    });
  }
};

/**
 * Get all education records for a student
 */
exports.getEducationsByStudent = async (req, res) => {
  try {
    const educations = await educationService.getEducationsByStudent(req.params.studentId);
    res.json(educations);
  } catch (error) {
    console.error("Error fetching student education records:", error);
    res.status(500).json({
      message: "Error fetching student education records",
      error: error.message
    });
  }
};

/**
 * Update an education record
 */
exports.updateEducation = async (req, res) => {
  try {
    const validation = validateUpdateEducation(req.body);
    if (!validation.isValid) {
      return res.status(400).json({
        message: "Validation failed",
        errors: validation.errors
      });
    }

    const updated = await educationService.updateEducation(req.params.id, validation.data, req.user);
    res.json(updated);
  } catch (error) {
    console.error("Error updating education record:", error);
    const statusCode = error.statusCode || 500;
    res.status(statusCode).json({
      message: error.message || "Error updating education record"
    });
  }
};

/**
 * Delete an education record
 */
exports.deleteEducation = async (req, res) => {
  try {
    await educationService.deleteEducation(req.params.id);
    res.json({
      message: "Education record deleted successfully",
      educationId: req.params.id
    });
  } catch (error) {
    console.error("Error deleting education record:", error);
    const statusCode = error.statusCode || 500;
    res.status(statusCode).json({
      message: error.message || "Error deleting education record"
    });
  }
};

/**
 * Get education gaps for a student
 */
exports.getEducationGaps = async (req, res) => {
  try {
    const gaps = await educationService.calculateEducationGaps(req.params.studentId);
    res.json(gaps);
  } catch (error) {
    console.error("Error calculating education gaps:", error);
    res.status(500).json({
      message: "Error calculating education gaps",
      error: error.message
    });
  }
};

/**
 * Update verification status
 */
exports.verifyEducation = async (req, res) => {
  try {
    if (req.user && req.user.role === "STUDENT") {
      return res.status(403).json({
        message: "Forbidden: Students are not authorized to verify education records"
      });
    }

    const raw = req.body.status !== undefined ? req.body.status : req.body.verificationStatus;
    if (raw === undefined || raw === null || raw === "") {
      return res.status(400).json({
        message: "Verification status is required"
      });
    }

    const status = normalizeVerificationStatus(raw);
    if (!status) {
      return res.status(400).json({
        message: "verificationStatus must be one of: PENDING, VERIFIED, REJECTED"
      });
    }

    const result = await educationService.updateVerificationStatus(req.params.id, status, req.user);
    res.json({
      message: `Education status updated to ${status}`,
      education: result
    });
  } catch (error) {
    console.error("Error verifying education record:", error);
    const statusCode = error.statusCode || 500;
    res.status(statusCode).json({
      message: error.message || "Error updating verification status"
    });
  }
};

/**
 * Update lock status
 */
exports.lockEducation = async (req, res) => {
  try {
    if (req.user && req.user.role === "STUDENT") {
      return res.status(403).json({
        message: "Forbidden: Students are not authorized to lock/unlock education records"
      });
    }

    const raw = req.body.status !== undefined ? req.body.status : req.body.lockStatus;
    if (raw === undefined || raw === null || raw === "") {
      return res.status(400).json({
        message: "Lock status is required"
      });
    }

    const status = normalizeLockStatus(raw);
    if (!status) {
      return res.status(400).json({
        message: "lockStatus must be one of: LOCKED, UNLOCKED"
      });
    }

    const result = await educationService.updateLockStatus(req.params.id, status, req.user);
    res.json({
      message: `Education lock status updated to ${status}`,
      education: result
    });
  } catch (error) {
    console.error("Error locking/unlocking education record:", error);
    const statusCode = error.statusCode || 500;
    res.status(statusCode).json({
      message: error.message || "Error updating lock status"
    });
  }
};

