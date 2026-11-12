const VALID_DOCUMENT_TYPES = [
  "CLASS_10_MARKSHEET",
  "CLASS_12_MARKSHEET",
  "CURRENT_DEGREE_MARKSHEET",
  "SEMESTER_MARKSHEET",
  "CERTIFICATE",
  "OTHER"
];

/**
 * Normalizes document type strings from various formats
 */
function normalizeDocumentType(type) {
  if (!type) return "OTHER";
  const cleaned = String(type).trim().toUpperCase().replace(/[\s-]+/g, "_");

  if (cleaned.includes("10") || cleaned.includes("CLASS_X")) return "CLASS_10_MARKSHEET";
  if (cleaned.includes("12") || cleaned.includes("CLASS_XII") || cleaned.includes("PUC")) return "CLASS_12_MARKSHEET";
  if (cleaned.includes("CURRENT") || cleaned.includes("DEGREE")) return "CURRENT_DEGREE_MARKSHEET";
  if (cleaned.includes("SEMESTER") || cleaned.includes("SEM")) return "SEMESTER_MARKSHEET";
  if (cleaned.includes("CERTIFICATE")) return "CERTIFICATE";

  if (VALID_DOCUMENT_TYPES.includes(cleaned)) return cleaned;
  return "OTHER";
}

/**
 * Normalizes document input supporting both camelCase and snake_case
 */
function normalizeDocumentInput(data = {}) {
  return {
    educationId: data.educationId || data.education_id || null,
    semesterResultId: data.semesterResultId || data.semester_result_id || null,
    studentId: data.studentId || data.student_id || null,
    documentType: normalizeDocumentType(data.documentType || data.document_type || data.type),
    fileName: data.fileName || data.file_name || data.name,
    fileUrl: data.fileUrl || data.file_url || data.url,
    fileSize: data.fileSize !== undefined ? Number(data.fileSize) : (data.file_size !== undefined ? Number(data.file_size) : null),
    mimeType: data.mimeType || data.mime_type || null,
    uploadedBy: data.uploadedBy || data.uploaded_by || null
  };
}

/**
 * Formats a document object to include both camelCase and snake_case properties
 * matching the API Contract and prompt requirements
 */
function formatDocumentResponse(doc) {
  if (!doc) return null;
  return {
    id: doc.id,
    education_id: doc.educationId,
    educationId: doc.educationId,
    semester_result_id: doc.semesterResultId,
    semesterResultId: doc.semesterResultId,
    student_id: doc.studentId,
    studentId: doc.studentId,
    document_type: doc.documentType,
    documentType: doc.documentType,
    file_name: doc.fileName,
    fileName: doc.fileName,
    file_url: doc.fileUrl,
    fileUrl: doc.fileUrl,
    file_size: doc.fileSize,
    fileSize: doc.fileSize,
    mime_type: doc.mimeType,
    mimeType: doc.mimeType,
    uploaded_by: doc.uploadedBy,
    uploadedBy: doc.uploadedBy,
    created_at: doc.createdAt,
    createdAt: doc.createdAt,
    updated_at: doc.updatedAt,
    updatedAt: doc.updatedAt,
    education: doc.education,
    semesterResult: doc.semesterResult
  };
}

/**
 * Validates document metadata payload for creation
 */
function validateCreateDocument(payload) {
  const errors = [];

  // Check for attempt to store binary data directly in the database
  if (payload.binary || payload.file_data || payload.data) {
    errors.push("Direct binary data storage in PostgreSQL is not allowed. Store files in file storage and supply file_url.");
  }

  const fileUrl = payload.fileUrl || payload.file_url;
  if (fileUrl && typeof fileUrl === "string" && fileUrl.startsWith("data:") && fileUrl.length > 50000) {
    errors.push("Direct base64 data URLs in PostgreSQL are not allowed. Store files in file storage and supply a hosted file_url.");
  }

  const normalized = normalizeDocumentInput(payload);

  if (!normalized.fileName || typeof normalized.fileName !== "string" || !normalized.fileName.trim()) {
    errors.push("file_name / fileName is required");
  }

  if (!normalized.fileUrl || typeof normalized.fileUrl !== "string" || !normalized.fileUrl.trim()) {
    errors.push("file_url / fileUrl is required");
  }

  if (!normalized.documentType || !VALID_DOCUMENT_TYPES.includes(normalized.documentType)) {
    errors.push(`document_type must be one of: ${VALID_DOCUMENT_TYPES.join(", ")}`);
  }

  return {
    isValid: errors.length === 0,
    errors,
    data: normalized
  };
}

/**
 * Validates document metadata payload for update
 */
function validateUpdateDocument(payload) {
  const errors = [];

  if (payload.binary || payload.file_data || payload.data) {
    errors.push("Direct binary data storage in PostgreSQL is not allowed. Store files in file storage and supply file_url.");
  }

  const normalized = normalizeDocumentInput(payload);

  if (payload.documentType !== undefined || payload.document_type !== undefined) {
    if (!VALID_DOCUMENT_TYPES.includes(normalized.documentType)) {
      errors.push(`document_type must be one of: ${VALID_DOCUMENT_TYPES.join(", ")}`);
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    data: normalized
  };
}

module.exports = {
  VALID_DOCUMENT_TYPES,
  normalizeDocumentType,
  normalizeDocumentInput,
  formatDocumentResponse,
  validateCreateDocument,
  validateUpdateDocument
};
