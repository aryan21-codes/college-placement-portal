const VALID_DOCUMENT_TYPES = [
  "CLASS_10_MARKSHEET",
  "CLASS_12_MARKSHEET",
  "CURRENT_DEGREE_MARKSHEET",
  "SEMESTER_MARKSHEET",
  "DEGREE_CERTIFICATE",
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
  if (cleaned.includes("CURRENT") || (cleaned.includes("DEGREE") && cleaned.includes("MARKSHEET"))) return "CURRENT_DEGREE_MARKSHEET";
  if (cleaned === "DEGREE_CERTIFICATE" || cleaned.includes("DEGREE")) return "DEGREE_CERTIFICATE";
  if (cleaned.includes("SEMESTER") || cleaned.includes("SEM")) return "SEMESTER_MARKSHEET";
  if (cleaned.includes("CERTIFICATE")) return "CERTIFICATE";

  if (VALID_DOCUMENT_TYPES.includes(cleaned)) return cleaned;
  return "OTHER";
}

/**
 * Maps document type to valid Prisma DocumentType enum
 */
function mapToPrismaDocumentType(type) {
  if (!type) return "OTHER";
  const norm = normalizeDocumentType(type);
  if (norm === "CLASS_10_MARKSHEET") return "CLASS_10_MARKSHEET";
  if (norm === "CLASS_12_MARKSHEET") return "CLASS_12_MARKSHEET";
  if (norm === "SEMESTER_MARKSHEET") return "SEMESTER_MARKSHEET";
  if (norm === "CURRENT_DEGREE_MARKSHEET" || norm === "DEGREE_CERTIFICATE") return "DEGREE_CERTIFICATE";
  return "OTHER";
}

/**
 * Normalizes document input supporting both camelCase and snake_case
 */
function normalizeDocumentInput(data = {}) {
  const docType = normalizeDocumentType(data.documentType || data.document_type || data.type);
  const size = data.fileSize !== undefined
    ? Number(data.fileSize)
    : (data.file_size !== undefined
        ? Number(data.file_size)
        : (data.sizeBytes !== undefined ? Number(data.sizeBytes) : null));

  return {
    educationId: data.educationId || data.education_id || null,
    semesterResultId: data.semesterResultId || data.semester_result_id || null,
    studentId: data.studentId || data.student_id || null,
    documentType: docType,
    fileName: data.fileName || data.file_name || data.name,
    fileUrl: data.fileUrl || data.file_url || data.url,
    fileSize: size,
    sizeBytes: size,
    mimeType: data.mimeType || data.mime_type || null,
    uploadedBy: data.uploadedBy || data.uploaded_by || null,
    storageKey: data.storageKey || data.storage_key || null
  };
}

/**
 * Formats a document object to include both camelCase and snake_case properties
 * matching the API Contract and prompt requirements
 */
function formatDocumentResponse(doc) {
  if (!doc) return null;
  const docType = doc.documentType || doc.type;
  const size = doc.fileSize !== undefined ? doc.fileSize : (doc.sizeBytes !== undefined ? doc.sizeBytes : null);
  const studentId = doc.studentId || doc.education?.studentId || null;

  let uploadedByVal = doc.uploadedBy;
  if (doc.uploadedBy && typeof doc.uploadedBy === "object") {
    uploadedByVal = doc.uploadedBy.email || doc.uploadedBy.id || null;
  } else if (!uploadedByVal && doc.uploadedById) {
    uploadedByVal = doc.uploadedById;
  }

  return {
    id: doc.id,
    education_id: doc.educationId,
    educationId: doc.educationId,
    semester_result_id: doc.semesterResultId,
    semesterResultId: doc.semesterResultId,
    student_id: studentId,
    studentId: studentId,
    document_type: docType,
    documentType: docType,
    type: mapToPrismaDocumentType(docType),
    file_name: doc.fileName,
    fileName: doc.fileName,
    file_url: doc.fileUrl,
    fileUrl: doc.fileUrl,
    storage_key: doc.storageKey,
    storageKey: doc.storageKey,
    file_size: size,
    fileSize: size,
    sizeBytes: size,
    size_bytes: size,
    mime_type: doc.mimeType,
    mimeType: doc.mimeType,
    uploaded_by: uploadedByVal,
    uploadedBy: uploadedByVal,
    verification_status: doc.verificationStatus || "PENDING",
    verificationStatus: doc.verificationStatus || "PENDING",
    verification_remarks: doc.verificationRemarks || null,
    verificationRemarks: doc.verificationRemarks || null,
    verified_by_id: doc.verifiedById || null,
    verifiedById: doc.verifiedById || null,
    verified_at: doc.verifiedAt || null,
    verifiedAt: doc.verifiedAt || null,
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
  mapToPrismaDocumentType,
  normalizeDocumentInput,
  formatDocumentResponse,
  validateCreateDocument,
  validateUpdateDocument
};
