const VALID_EDUCATION_TYPES = [
  "CURRENT",
  "CLASS_12",
  "CLASS_10",
  "DIPLOMA",
  "POST_GRADUATION",
  "UNDERGRADUATE",
  "POSTGRADUATE",
  "OTHER"
];

const VALID_VERIFICATION_STATUSES = ["PENDING", "VERIFIED", "REJECTED"];
const VALID_LOCK_STATUSES = ["LOCKED", "UNLOCKED"];

/**
 * Normalizes education type strings from various formats (e.g. "Class 10", "10th", "class_10")
 */
function normalizeEducationType(type) {
  if (type === undefined || type === null) return undefined;
  const cleaned = String(type).trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (cleaned === "10TH" || cleaned === "CLASS_10TH" || cleaned === "CLASS_X") return "CLASS_10";
  if (cleaned === "12TH" || cleaned === "CLASS_12TH" || cleaned === "CLASS_XII" || cleaned === "PUC") return "CLASS_12";
  if (cleaned === "CURRENT" || cleaned === "UNDERGRADUATE" || cleaned === "B.E." || cleaned === "BTECH") return "CURRENT";
  if (VALID_EDUCATION_TYPES.includes(cleaned)) return cleaned;
  return cleaned;
}

/**
 * Strictly normalizes verification status.
 * Returns:
 * - undefined if input is undefined/null (not supplied)
 * - "VERIFIED" | "PENDING" | "REJECTED" if valid
 * - null if invalid (NEVER silently converts invalid value to a default)
 */
function normalizeVerificationStatus(status) {
  if (status === undefined || status === null) return undefined;
  if (status === true || status === "true") return "VERIFIED";
  if (status === false || status === "false") return "PENDING";
  const cleaned = String(status).trim().toUpperCase();
  if (VALID_VERIFICATION_STATUSES.includes(cleaned)) {
    return cleaned;
  }
  return null; // Invalid value flag
}

/**
 * Strictly normalizes lock status.
 * Returns:
 * - undefined if input is undefined/null (not supplied)
 * - "LOCKED" | "UNLOCKED" if valid
 * - null if invalid (NEVER silently converts invalid value to a default)
 */
function normalizeLockStatus(status) {
  if (status === undefined || status === null) return undefined;
  if (status === true || status === "true") return "LOCKED";
  if (status === false || status === "false") return "UNLOCKED";
  const cleaned = String(status).trim().toUpperCase();
  if (VALID_LOCK_STATUSES.includes(cleaned)) {
    return cleaned;
  }
  return null; // Invalid value flag
}

/**
 * Normalizes education input data for CREATE (POST) operations.
 * Applies proper system defaults for omitted fields.
 */
function normalizeEducationCreateInput(data = {}) {
  const rawVerification = data.verificationStatus !== undefined ? data.verificationStatus : data.verification_status;
  const rawLock = data.lockStatus !== undefined ? data.lockStatus : data.lock_status;

  const normalized = {
    studentId: data.studentId || data.student_id,
    institutionName: data.institutionName || data.institution_name || data.institution,
    boardOrUniversity: data.boardOrUniversity || data.board_or_university || data.board || data.university,
    degreeOrProgram: data.degreeOrProgram || data.degree_or_program || data.degree || data.program,
    department: data.department,
    branch: data.branch || data.branch_or_specialization || data.specialization,
    educationType: normalizeEducationType(data.educationType || data.education_type || data.type),
    studyMode: data.studyMode || data.study_mode || data.education_mode || "Full Time",
    startYear: data.startYear !== undefined ? Number(data.startYear) : (data.start_year !== undefined ? Number(data.start_year) : undefined),
    endYear: data.endYear !== undefined ? Number(data.endYear) : (data.end_year !== undefined ? Number(data.end_year) : undefined),
    marksObtained: data.marksObtained !== undefined ? Number(data.marksObtained) : (data.marks_obtained !== undefined ? Number(data.marks_obtained) : undefined),
    maxMarks: data.maxMarks !== undefined ? Number(data.maxMarks) : (data.max_marks !== undefined ? Number(data.max_marks) : (data.maximum_marks !== undefined ? Number(data.maximum_marks) : undefined)),
    percentage: data.percentage !== undefined ? Number(data.percentage) : (data.cgpa_or_percentage !== undefined ? Number(data.cgpa_or_percentage) : undefined),
    cgpa: data.cgpa !== undefined ? Number(data.cgpa) : undefined,
    verificationStatus: rawVerification !== undefined ? normalizeVerificationStatus(rawVerification) : "PENDING",
    lockStatus: rawLock !== undefined ? normalizeLockStatus(rawLock) : "UNLOCKED",
    institutionalRollNo: data.institutionalRollNo || data.institutional_roll_no || data.roll_number || data.rollNumber,
    currentSemester: data.currentSemester !== undefined ? String(data.currentSemester) : (data.current_semester !== undefined ? String(data.current_semester) : undefined),
    passoutBatch: data.passoutBatch !== undefined ? Number(data.passoutBatch) : (data.passout_batch !== undefined ? Number(data.passout_batch) : undefined)
  };

  // Auto-calculate percentage if marksObtained and maxMarks are available
  if (normalized.percentage === undefined && normalized.marksObtained !== undefined && normalized.maxMarks && normalized.maxMarks > 0) {
    normalized.percentage = Number(((normalized.marksObtained / normalized.maxMarks) * 100).toFixed(2));
  }

  // Auto-calculate approximate percentage from CGPA if missing
  if (normalized.percentage === undefined && normalized.cgpa !== undefined && normalized.cgpa > 0) {
    normalized.percentage = Number((normalized.cgpa * 10).toFixed(2));
  }

  return normalized;
}

/**
 * Normalizes education input data for UPDATE (PUT) operations.
 * ONLY normalizes fields that are explicitly provided in the request payload.
 * Preserves existing database values for omitted fields without setting defaults.
 */
function normalizeEducationUpdateInput(data = {}) {
  const normalized = {};

  if (data.studentId !== undefined || data.student_id !== undefined) {
    normalized.studentId = data.studentId || data.student_id;
  }

  if (data.institutionName !== undefined || data.institution_name !== undefined || data.institution !== undefined) {
    normalized.institutionName = data.institutionName || data.institution_name || data.institution;
  }

  if (data.boardOrUniversity !== undefined || data.board_or_university !== undefined || data.board !== undefined || data.university !== undefined) {
    normalized.boardOrUniversity = data.boardOrUniversity || data.board_or_university || data.board || data.university;
  }

  if (data.degreeOrProgram !== undefined || data.degree_or_program !== undefined || data.degree !== undefined || data.program !== undefined) {
    normalized.degreeOrProgram = data.degreeOrProgram || data.degree_or_program || data.degree || data.program;
  }

  if (data.department !== undefined) {
    normalized.department = data.department;
  }

  if (data.branch !== undefined || data.branch_or_specialization !== undefined || data.specialization !== undefined) {
    normalized.branch = data.branch || data.branch_or_specialization || data.specialization;
  }

  if (data.educationType !== undefined || data.education_type !== undefined || data.type !== undefined) {
    normalized.educationType = normalizeEducationType(data.educationType || data.education_type || data.type);
  }

  if (data.studyMode !== undefined || data.study_mode !== undefined || data.education_mode !== undefined) {
    normalized.studyMode = data.studyMode || data.study_mode || data.education_mode;
  }

  if (data.startYear !== undefined || data.start_year !== undefined) {
    const val = data.startYear !== undefined ? data.startYear : data.start_year;
    normalized.startYear = val !== null ? Number(val) : null;
  }

  if (data.endYear !== undefined || data.end_year !== undefined) {
    const val = data.endYear !== undefined ? data.endYear : data.end_year;
    normalized.endYear = val !== null ? Number(val) : null;
  }

  if (data.marksObtained !== undefined || data.marks_obtained !== undefined) {
    const val = data.marksObtained !== undefined ? data.marksObtained : data.marks_obtained;
    normalized.marksObtained = val !== null ? Number(val) : null;
  }

  if (data.maxMarks !== undefined || data.max_marks !== undefined || data.maximum_marks !== undefined) {
    const val = data.maxMarks !== undefined ? data.maxMarks : (data.max_marks !== undefined ? data.max_marks : data.maximum_marks);
    normalized.maxMarks = val !== null ? Number(val) : null;
  }

  if (data.percentage !== undefined || data.cgpa_or_percentage !== undefined) {
    const val = data.percentage !== undefined ? data.percentage : data.cgpa_or_percentage;
    normalized.percentage = val !== null ? Number(val) : null;
  }

  if (data.cgpa !== undefined) {
    normalized.cgpa = data.cgpa !== null ? Number(data.cgpa) : null;
  }

  // Strict verification and lock status normalization for updates (no default fallback)
  if (data.verificationStatus !== undefined || data.verification_status !== undefined) {
    const raw = data.verificationStatus !== undefined ? data.verificationStatus : data.verification_status;
    normalized.verificationStatus = normalizeVerificationStatus(raw);
  }

  if (data.lockStatus !== undefined || data.lock_status !== undefined) {
    const raw = data.lockStatus !== undefined ? data.lockStatus : data.lock_status;
    normalized.lockStatus = normalizeLockStatus(raw);
  }

  if (data.institutionalRollNo !== undefined || data.institutional_roll_no !== undefined || data.roll_number !== undefined || data.rollNumber !== undefined) {
    normalized.institutionalRollNo = data.institutionalRollNo || data.institutional_roll_no || data.roll_number || data.rollNumber;
  }

  if (data.currentSemester !== undefined || data.current_semester !== undefined) {
    const val = data.currentSemester !== undefined ? data.currentSemester : data.current_semester;
    normalized.currentSemester = val !== null ? String(val) : null;
  }

  if (data.passoutBatch !== undefined || data.passout_batch !== undefined) {
    const val = data.passoutBatch !== undefined ? data.passoutBatch : data.passout_batch;
    normalized.passoutBatch = val !== null ? Number(val) : null;
  }

  // Auto-calculate percentage if marks were explicitly provided and percentage was omitted
  if (normalized.percentage === undefined && normalized.marksObtained !== undefined && normalized.maxMarks && normalized.maxMarks > 0) {
    normalized.percentage = Number(((normalized.marksObtained / normalized.maxMarks) * 100).toFixed(2));
  }

  return normalized;
}

/**
 * Validates education payload for creation
 */
function validateCreateEducation(payload) {
  const errors = [];
  const normalized = normalizeEducationCreateInput(payload);

  if (!normalized.studentId) {
    errors.push("studentId is required");
  }

  if (!normalized.institutionName || typeof normalized.institutionName !== "string" || !normalized.institutionName.trim()) {
    errors.push("institutionName is required");
  }

  if (!normalized.degreeOrProgram || typeof normalized.degreeOrProgram !== "string" || !normalized.degreeOrProgram.trim()) {
    errors.push("degreeOrProgram is required");
  }

  if (!normalized.educationType) {
    errors.push("educationType is required");
  } else if (!VALID_EDUCATION_TYPES.includes(normalized.educationType)) {
    errors.push(`educationType must be one of: ${VALID_EDUCATION_TYPES.join(", ")}`);
  }

  // Reject invalid verification status (cannot silently default)
  const rawVerification = payload.verificationStatus !== undefined ? payload.verificationStatus : payload.verification_status;
  if (rawVerification !== undefined && normalized.verificationStatus === null) {
    errors.push(`verificationStatus must be one of: ${VALID_VERIFICATION_STATUSES.join(", ")}`);
  }

  // Reject invalid lock status (cannot silently default)
  const rawLock = payload.lockStatus !== undefined ? payload.lockStatus : payload.lock_status;
  if (rawLock !== undefined && normalized.lockStatus === null) {
    errors.push(`lockStatus must be one of: ${VALID_LOCK_STATUSES.join(", ")}`);
  }

  if (normalized.startYear !== undefined && (isNaN(normalized.startYear) || normalized.startYear < 1950 || normalized.startYear > 2100)) {
    errors.push("startYear must be a valid 4-digit year");
  }

  if (normalized.endYear !== undefined && (isNaN(normalized.endYear) || normalized.endYear < 1950 || normalized.endYear > 2100)) {
    errors.push("endYear must be a valid 4-digit year");
  }

  if (normalized.startYear !== undefined && normalized.endYear !== undefined && normalized.startYear > normalized.endYear) {
    errors.push("startYear cannot be greater than endYear");
  }

  if (normalized.marksObtained !== undefined && (isNaN(normalized.marksObtained) || normalized.marksObtained < 0)) {
    errors.push("marksObtained must be a non-negative number");
  }

  if (normalized.maxMarks !== undefined && (isNaN(normalized.maxMarks) || normalized.maxMarks <= 0)) {
    errors.push("maxMarks must be a positive number");
  }

  if (normalized.marksObtained !== undefined && normalized.maxMarks !== undefined && normalized.marksObtained > normalized.maxMarks) {
    errors.push("marksObtained cannot exceed maxMarks");
  }

  if (normalized.cgpa !== undefined && (isNaN(normalized.cgpa) || normalized.cgpa < 0 || normalized.cgpa > 10)) {
    errors.push("cgpa must be between 0 and 10");
  }

  if (normalized.percentage !== undefined && (isNaN(normalized.percentage) || normalized.percentage < 0 || normalized.percentage > 100)) {
    errors.push("percentage must be between 0 and 100");
  }

  return {
    isValid: errors.length === 0,
    errors,
    data: normalized
  };
}

/**
 * Validates education payload for update (PUT)
 */
function validateUpdateEducation(payload) {
  const errors = [];
  const normalized = normalizeEducationUpdateInput(payload);

  // Reject invalid verification status explicitly with 400
  const rawVerification = payload.verificationStatus !== undefined ? payload.verificationStatus : payload.verification_status;
  if (rawVerification !== undefined && normalized.verificationStatus === null) {
    errors.push(`verificationStatus must be one of: ${VALID_VERIFICATION_STATUSES.join(", ")}`);
  }

  // Reject invalid lock status explicitly with 400
  const rawLock = payload.lockStatus !== undefined ? payload.lockStatus : payload.lock_status;
  if (rawLock !== undefined && normalized.lockStatus === null) {
    errors.push(`lockStatus must be one of: ${VALID_LOCK_STATUSES.join(", ")}`);
  }

  if (normalized.educationType && !VALID_EDUCATION_TYPES.includes(normalized.educationType)) {
    errors.push(`educationType must be one of: ${VALID_EDUCATION_TYPES.join(", ")}`);
  }

  if (normalized.startYear !== undefined && normalized.startYear !== null && (isNaN(normalized.startYear) || normalized.startYear < 1950 || normalized.startYear > 2100)) {
    errors.push("startYear must be a valid 4-digit year");
  }

  if (normalized.endYear !== undefined && normalized.endYear !== null && (isNaN(normalized.endYear) || normalized.endYear < 1950 || normalized.endYear > 2100)) {
    errors.push("endYear must be a valid 4-digit year");
  }

  if (normalized.startYear !== undefined && normalized.endYear !== undefined && normalized.startYear !== null && normalized.endYear !== null && normalized.startYear > normalized.endYear) {
    errors.push("startYear cannot be greater than endYear");
  }

  if (normalized.marksObtained !== undefined && normalized.marksObtained !== null && (isNaN(normalized.marksObtained) || normalized.marksObtained < 0)) {
    errors.push("marksObtained must be a non-negative number");
  }

  if (normalized.maxMarks !== undefined && normalized.maxMarks !== null && (isNaN(normalized.maxMarks) || normalized.maxMarks <= 0)) {
    errors.push("maxMarks must be a positive number");
  }

  if (normalized.marksObtained !== undefined && normalized.maxMarks !== undefined && normalized.marksObtained !== null && normalized.maxMarks !== null && normalized.marksObtained > normalized.maxMarks) {
    errors.push("marksObtained cannot exceed maxMarks");
  }

  if (normalized.cgpa !== undefined && normalized.cgpa !== null && (isNaN(normalized.cgpa) || normalized.cgpa < 0 || normalized.cgpa > 10)) {
    errors.push("cgpa must be between 0 and 10");
  }

  if (normalized.percentage !== undefined && normalized.percentage !== null && (isNaN(normalized.percentage) || normalized.percentage < 0 || normalized.percentage > 100)) {
    errors.push("percentage must be between 0 and 100");
  }

  return {
    isValid: errors.length === 0,
    errors,
    data: normalized
  };
}

module.exports = {
  VALID_EDUCATION_TYPES,
  VALID_VERIFICATION_STATUSES,
  VALID_LOCK_STATUSES,
  normalizeEducationType,
  normalizeVerificationStatus,
  normalizeLockStatus,
  normalizeEducationCreateInput,
  normalizeEducationUpdateInput,
  // Backwards compatibility alias
  normalizeEducationInput: normalizeEducationCreateInput,
  validateCreateEducation,
  validateUpdateEducation
};
