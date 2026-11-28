const documentService = require("./document.service");
const ApiResponse = require("../../utils/ApiResponse");
const ApiError = require("../../utils/ApiError");
const asyncHandler = require("../../utils/asyncHandler");
const {
  validateCreateDocument,
  validateUpdateDocument
} = require("./document.validation");

/**
 * Create document metadata or process file upload
 */
const createDocument = asyncHandler(async (req, res) => {
  // If file uploaded via Multer multipart form-data
  if (req.file) {
    const payload = {
      educationId: req.body.educationId || req.body.education_id,
      semesterResultId: req.body.semesterResultId || req.body.semester_result_id || null,
      documentType: req.body.documentType || req.body.document_type || req.body.type || "OTHER"
    };

    const doc = await documentService.createDocument(payload, req.user, req.file);
    return ApiResponse.created(res, "Document uploaded successfully", doc);
  }

  // Otherwise JSON metadata creation
  const validation = validateCreateDocument(req.body);
  if (!validation.isValid) {
    throw ApiError.badRequest("Validation failed", validation.errors, "VALIDATION_ERROR");
  }

  const doc = await documentService.createDocument(validation.data, req.user);
  return ApiResponse.created(res, "Document metadata created successfully", doc);
});

/**
 * Get all documents with optional filters
 */
const getDocuments = asyncHandler(async (req, res) => {
  const docs = await documentService.getDocuments(req.query, req.user);
  return ApiResponse.ok(res, "Documents retrieved successfully", docs);
});

/**
 * Get document by ID
 */
const getDocumentById = asyncHandler(async (req, res) => {
  const doc = await documentService.getDocumentById(req.params.id, req.user);
  return ApiResponse.ok(res, "Document retrieved successfully", doc);
});

/**
 * Get documents for an education record
 */
const getDocumentsByEducation = asyncHandler(async (req, res) => {
  const docs = await documentService.getDocumentsByEducation(req.params.educationId, req.user);
  return ApiResponse.ok(res, "Education documents retrieved successfully", docs);
});

/**
 * Get documents for a semester result
 */
const getDocumentsBySemesterResult = asyncHandler(async (req, res) => {
  const docs = await documentService.getDocumentsBySemesterResult(req.params.semesterResultId, req.user);
  return ApiResponse.ok(res, "Semester documents retrieved successfully", docs);
});

/**
 * Get documents for a student
 */
const getDocumentsByStudent = asyncHandler(async (req, res) => {
  const docs = await documentService.getDocumentsByStudent(req.params.studentId, req.user);
  return ApiResponse.ok(res, "Student documents retrieved successfully", docs);
});

/**
 * Get documents for a student
 */
exports.getDocumentsByStudent = async (req, res) => {
  try {
    const docs = await documentService.getDocumentsByStudent(req.params.studentId);
    res.json(docs.map(formatDocumentResponse));
  } catch (error) {
    console.error("Error fetching student documents:", error);
    const statusCode = error.statusCode || 500;
    res.status(statusCode).json({
      message: error.message || "Error fetching student documents"
    });
  }
};

/**
 * Update document metadata
 */
const updateDocument = asyncHandler(async (req, res) => {
  const validation = validateUpdateDocument(req.body);
  if (!validation.isValid) {
    throw ApiError.badRequest("Validation failed", validation.errors, "VALIDATION_ERROR");
  }

  const updated = await documentService.updateDocument(req.params.id, validation.data, req.user);
  return ApiResponse.ok(res, "Document metadata updated successfully", updated);
});

/**
 * Delete document metadata and stored file
 */
const deleteDocument = asyncHandler(async (req, res) => {
  const result = await documentService.deleteDocument(req.params.id, req.user);
  return ApiResponse.ok(res, result.message, { documentId: result.documentId });
});

module.exports = {
  createDocument,
  getDocuments,
  getDocumentById,
  getDocumentsByEducation,
  getDocumentsBySemesterResult,
  getDocumentsByStudent,
  updateDocument,
  deleteDocument
};
