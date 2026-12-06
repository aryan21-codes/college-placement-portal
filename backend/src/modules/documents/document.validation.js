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

const SERVER_DOCUMENT_URL_REGEX = /^\/uploads\/documents\/([A-Za-z0-9._-]+)$/;

/**
 * Checks whether a document URL is strictly a safe server-generated
 * authenticated download path (/uploads/documents/<filename>).
 */
function isValidServerDocumentUrl(rawUrl) {
  if (typeof rawUrl !== "string") return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.includes("..")) return false;
  const match = trimmed.match(SERVER_DOCUMENT_URL_REGEX);
  if (!match) return false;
  const filename = match[1];
  return filename !== "." && filename !== "..";
}

/**
 * Validates document fileUrl for create and update requests, rejecting unsafe
 * schemes (javascript:, data:, file:, external http(s):, protocol-relative //, traversal).
 */
function validateDocumentFileUrl(rawFileUrl, errors, { required = false } = {}) {
  if (rawFileUrl === undefined) {
    if (required) {
      errors.push("file_url / fileUrl is required");
    }
    return;
  }

  if (typeof rawFileUrl !== "string" || !rawFileUrl.trim()) {
    errors.push(
      required
        ? "file_url / fileUrl is required"
        : "file_url / fileUrl must be a valid authenticated document URL (/uploads/documents/<filename>)"
    );
    return;
  }

  const trimmed = rawFileUrl.trim();
  if (/^data:/i.test(trimmed)) {
    errors.push("Direct base64 data URLs in PostgreSQL are not allowed. Store files in file storage and supply a hosted file_url.");
    return;
  }

  if (!isValidServerDocumentUrl(trimmed)) {
    errors.push("file_url / fileUrl must be a valid authenticated document URL (/uploads/documents/<filename>)");
  }
}

/**
 * Extracts raw file size across supported aliases (fileSize, file_size, sizeBytes).
 */
function extractRawFileSize(data = {}) {
  if (data.fileSize !== undefined) return data.fileSize;
  if (data.file_size !== undefined) return data.file_size;
  return data.sizeBytes;
}

/**
 * Strictly parses a file size without silently coercing null, empty strings,
 * booleans, or invalid values to 0.
 * Returns undefined when omitted, null when explicitly null, a finite non-negative
 * number when valid, or NaN for invalid inputs.
 */
function parseFileSize(raw) {
  if (raw === undefined) return undefined;
  if (raw === null) return null;

  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw >= 0 ? raw : NaN;
  }

  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (trimmed === "") return NaN;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : NaN;
  }

  return NaN;
}

/**
 * Normalizes document input supporting both camelCase and snake_case for creation
 */
function normalizeDocumentInput(data = {}) {
  const docType = normalizeDocumentType(data.documentType || data.document_type || data.type);
  const rawSize = extractRawFileSize(data);
  const size = rawSize === undefined ? null : parseFileSize(rawSize);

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
 * Normalizes document input for UPDATE (PUT) operations.
 * Only normalizes explicitly supplied fields and preserves omitted fields as undefined.
 */
function normalizeDocumentUpdateInput(data = {}) {
  const normalized = {};

  if (data.educationId !== undefined || data.education_id !== undefined) {
    normalized.educationId = data.educationId !== undefined ? data.educationId : data.education_id;
  }
  if (data.semesterResultId !== undefined || data.semester_result_id !== undefined) {
    normalized.semesterResultId = data.semesterResultId !== undefined ? data.semesterResultId : data.semester_result_id;
  }
  if (data.studentId !== undefined || data.student_id !== undefined) {
    normalized.studentId = data.studentId !== undefined ? data.studentId : data.student_id;
  }
  if (data.documentType !== undefined || data.document_type !== undefined || data.type !== undefined) {
    const rawType = data.documentType !== undefined ? data.documentType : (data.document_type !== undefined ? data.document_type : data.type);
    normalized.documentType = normalizeDocumentType(rawType);
  }
  if (data.fileName !== undefined || data.file_name !== undefined || data.name !== undefined) {
    normalized.fileName = data.fileName !== undefined ? data.fileName : (data.file_name !== undefined ? data.file_name : data.name);
  }
  if (data.fileUrl !== undefined || data.file_url !== undefined || data.url !== undefined) {
    normalized.fileUrl = data.fileUrl !== undefined ? data.fileUrl : (data.file_url !== undefined ? data.file_url : data.url);
  }
  if (data.fileSize !== undefined || data.file_size !== undefined || data.sizeBytes !== undefined) {
    const val = extractRawFileSize(data);
    normalized.fileSize = parseFileSize(val);
    normalized.sizeBytes = normalized.fileSize;
  }
  if (data.mimeType !== undefined || data.mime_type !== undefined) {
    normalized.mimeType = data.mimeType !== undefined ? data.mimeType : data.mime_type;
  }

  return normalized;
}

/**
 * Formats a Prisma EducationDocument object to include both camelCase and snake_case properties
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
function validateCreateDocument(payload = {}) {
  const errors = [];

  if (payload.binary || payload.file_data || payload.data) {
    errors.push("Direct binary data storage in PostgreSQL is not allowed. Store files in file storage and supply file_url.");
  }

  const normalized = normalizeDocumentInput(payload);

  if (!normalized.fileName || typeof normalized.fileName !== "string" || !normalized.fileName.trim()) {
    errors.push("file_name / fileName is required");
  }

  validateDocumentFileUrl(normalized.fileUrl, errors, { required: true });
  if (typeof normalized.fileUrl === "string") {
    normalized.fileUrl = normalized.fileUrl.trim();
  }

  if (!normalized.documentType || !VALID_DOCUMENT_TYPES.includes(normalized.documentType)) {
    errors.push(`document_type must be one of: ${VALID_DOCUMENT_TYPES.join(", ")}`);
  }

  if (normalized.fileSize !== null && (typeof normalized.fileSize !== "number" || !Number.isFinite(normalized.fileSize) || normalized.fileSize < 0)) {
    errors.push("file_size / fileSize must be a finite, non-negative number");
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
function validateUpdateDocument(payload = {}) {
  const errors = [];

  if (payload.binary || payload.file_data || payload.data) {
    errors.push("Direct binary data storage in PostgreSQL is not allowed. Store files in file storage and supply file_url.");
  }

  const normalized = normalizeDocumentUpdateInput(payload);

  if (
    payload.fileUrl !== undefined ||
    payload.file_url !== undefined ||
    payload.url !== undefined ||
    normalized.fileUrl !== undefined
  ) {
    errors.push("file_url / fileUrl cannot be modified via metadata update");
  }

  if (payload.documentType !== undefined || payload.document_type !== undefined || payload.type !== undefined) {
    if (!VALID_DOCUMENT_TYPES.includes(normalized.documentType)) {
      errors.push(`document_type must be one of: ${VALID_DOCUMENT_TYPES.join(", ")}`);
    }
  }

  if (payload.fileSize === null || payload.file_size === null || payload.sizeBytes === null) {
    errors.push("file_size / fileSize cannot be null during update");
  } else if (
    normalized.fileSize !== undefined &&
    (typeof normalized.fileSize !== "number" || !Number.isFinite(normalized.fileSize) || normalized.fileSize < 0)
  ) {
    errors.push("file_size / fileSize must be a finite, non-negative number");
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
  isValidServerDocumentUrl,
  parseFileSize,
  normalizeDocumentInput,
  normalizeDocumentUpdateInput,
  formatDocumentResponse,
  validateCreateDocument,
  validateUpdateDocument
};
