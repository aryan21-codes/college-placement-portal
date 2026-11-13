const documentService = require("./document.service");
const {
  validateCreateDocument,
  validateUpdateDocument,
  formatDocumentResponse
} = require("./document.validation");

/**
 * Create document metadata
 */
exports.createDocument = async (req, res) => {
  try {
    const validation = validateCreateDocument(req.body);
    if (!validation.isValid) {
      return res.status(400).json({
        message: "Validation failed",
        errors: validation.errors
      });
    }

    const doc = await documentService.createDocument(validation.data);
    res.status(201).json(formatDocumentResponse(doc));
  } catch (error) {
    console.error("Error creating document record:", error);
    const statusCode = error.statusCode || 500;
    res.status(statusCode).json({
      message: error.message || "Error creating document metadata"
    });
  }
};

/**
 * Get all documents with optional filters
 */
exports.getDocuments = async (req, res) => {
  try {
    const docs = await documentService.getDocuments(req.query);
    res.json(docs.map(formatDocumentResponse));
  } catch (error) {
    console.error("Error fetching documents:", error);
    res.status(500).json({
      message: "Error fetching documents",
      error: error.message
    });
  }
};

/**
 * Get document by ID
 */
exports.getDocumentById = async (req, res) => {
  try {
    const doc = await documentService.getDocumentById(req.params.id);
    if (!doc) {
      return res.status(404).json({
        message: "Document not found"
      });
    }
    res.json(formatDocumentResponse(doc));
  } catch (error) {
    console.error("Error fetching document:", error);
    res.status(500).json({
      message: "Error fetching document",
      error: error.message
    });
  }
};

/**
 * Get documents for an education record
 */
exports.getDocumentsByEducation = async (req, res) => {
  try {
    const docs = await documentService.getDocumentsByEducation(req.params.educationId);
    res.json(docs.map(formatDocumentResponse));
  } catch (error) {
    console.error("Error fetching education documents:", error);
    res.status(500).json({
      message: "Error fetching education documents",
      error: error.message
    });
  }
};

/**
 * Get documents for a semester result
 */
exports.getDocumentsBySemesterResult = async (req, res) => {
  try {
    const docs = await documentService.getDocumentsBySemesterResult(req.params.semesterResultId);
    res.json(docs.map(formatDocumentResponse));
  } catch (error) {
    console.error("Error fetching semester documents:", error);
    res.status(500).json({
      message: "Error fetching semester documents",
      error: error.message
    });
  }
};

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
exports.updateDocument = async (req, res) => {
  try {
    const validation = validateUpdateDocument(req.body);
    if (!validation.isValid) {
      return res.status(400).json({
        message: "Validation failed",
        errors: validation.errors
      });
    }

    const updated = await documentService.updateDocument(req.params.id, validation.data);
    res.json(formatDocumentResponse(updated));
  } catch (error) {
    console.error("Error updating document record:", error);
    const statusCode = error.statusCode || 500;
    res.status(statusCode).json({
      message: error.message || "Error updating document metadata"
    });
  }
};

/**
 * Delete document metadata
 */
exports.deleteDocument = async (req, res) => {
  try {
    await documentService.deleteDocument(req.params.id);
    res.json({
      message: "Document metadata deleted successfully",
      documentId: req.params.id
    });
  } catch (error) {
    console.error("Error deleting document record:", error);
    const statusCode = error.statusCode || 500;
    res.status(statusCode).json({
      message: error.message || "Error deleting document metadata"
    });
  }
};

