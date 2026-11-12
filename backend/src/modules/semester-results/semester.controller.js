const semesterService = require("./semester.service");
const {
  validateCreateSemesterResult,
  validateUpdateSemesterResult,
  validateBulkSemesterResults
} = require("./semester.validation");

/**
 * Create or upsert a single semester result
 */
exports.createSemesterResult = async (req, res) => {
  try {
    const validation = validateCreateSemesterResult(req.body);
    if (!validation.isValid) {
      return res.status(400).json({
        message: "Validation failed",
        errors: validation.errors
      });
    }

    const result = await semesterService.createSemesterResult(validation.data);
    res.status(201).json(result);
  } catch (error) {
    console.error("Error creating semester result:", error);
    const statusCode = error.statusCode || 500;
    res.status(statusCode).json({
      message: error.message || "Error creating semester result"
    });
  }
};

/**
 * Bulk create or update semester results for an education record
 */
exports.bulkUpsertSemesterResults = async (req, res) => {
  try {
    const validation = validateBulkSemesterResults(req.body);
    if (!validation.isValid) {
      return res.status(400).json({
        message: "Validation failed",
        errors: validation.errors
      });
    }

    const educationId = validation.educationId || validation.data[0].educationId;
    const results = await semesterService.bulkCreateOrUpdateSemesterResults(
      educationId,
      validation.data
    );

    res.status(201).json({
      message: "Semester results updated successfully",
      educationId,
      count: results.length,
      data: results
    });
  } catch (error) {
    console.error("Error bulk updating semester results:", error);
    const statusCode = error.statusCode || 500;
    res.status(statusCode).json({
      message: error.message || "Error bulk updating semester results"
    });
  }
};

/**
 * Get all semester results for an education record
 */
exports.getSemesterResultsByEducation = async (req, res) => {
  try {
    const results = await semesterService.getSemesterResultsByEducation(req.params.educationId);
    res.json(results);
  } catch (error) {
    console.error("Error fetching semester results:", error);
    res.status(500).json({
      message: "Error fetching semester results",
      error: error.message
    });
  }
};

/**
 * Get single semester result by ID
 */
exports.getSemesterResultById = async (req, res) => {
  try {
    const result = await semesterService.getSemesterResultById(req.params.id);
    if (!result) {
      return res.status(404).json({
        message: "Semester result not found"
      });
    }
    res.json(result);
  } catch (error) {
    console.error("Error fetching semester result:", error);
    res.status(500).json({
      message: "Error fetching semester result",
      error: error.message
    });
  }
};

/**
 * Update a semester result
 */
exports.updateSemesterResult = async (req, res) => {
  try {
    const validation = validateUpdateSemesterResult(req.body);
    if (!validation.isValid) {
      return res.status(400).json({
        message: "Validation failed",
        errors: validation.errors
      });
    }

    const updated = await semesterService.updateSemesterResult(req.params.id, validation.data);
    res.json(updated);
  } catch (error) {
    console.error("Error updating semester result:", error);
    const statusCode = error.statusCode || 500;
    res.status(statusCode).json({
      message: error.message || "Error updating semester result"
    });
  }
};

/**
 * Delete a semester result
 */
exports.deleteSemesterResult = async (req, res) => {
  try {
    await semesterService.deleteSemesterResult(req.params.id);
    res.json({
      message: "Semester result deleted successfully",
      semesterResultId: req.params.id
    });
  } catch (error) {
    console.error("Error deleting semester result:", error);
    const statusCode = error.statusCode || 500;
    res.status(statusCode).json({
      message: error.message || "Error deleting semester result"
    });
  }
};

