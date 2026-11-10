const VALID_EDUCATION_TYPES = [
  "CURRENT",
  "CLASS_12",
  "CLASS_10",
  "DIPLOMA",
  "POST_GRADUATION",
  "OTHER"
];

const VALID_VERIFICATION_STATUSES = ["PENDING", "VERIFIED", "REJECTED"];
const VALID_LOCK_STATUSES = ["LOCKED", "UNLOCKED"];

/**
 * Normalizes education type strings from various formats (e.g. "Class 10", "10th", "class_10")
 */
function normalizeEducationType(type) {
  if (!type) return null;
  const cleaned = String(type).trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (cleaned === "10TH" || cleaned === "CLASS_10TH" || cleaned === "CLASS_X") return "CLASS_10";
  if (cleaned === "12TH" || cleaned === "CLASS_12TH" || cleaned === "CLASS_XII" || cleaned === "PUC") return "CLASS_12";
  if (VALID_EDUCATION_TYPES.includes(cleaned)) return cleaned;
  return cleaned;
}

/**
 * Normalizes verification status from string or boolean
 */
function normalizeVerificationStatus(status) {
  if (status === true || status === "true") return "VERIFIED";
  if (status === false || status === "false") return "PENDING";
  if (!status) return "PENDING";
  const cleaned = String(status).trim().toUpperCase();
  return VALID_VERIFICATION_STATUSES.includes(cleaned) ? cleaned : "PENDING";
}

/**
 * Normalizes lock status from string or boolean
 */
function normalizeLockStatus(status) {
  if (status === true || status === "true") return "LOCKED";
  if (status === false || status === "false") return "UNLOCKED";
  if (!status) return "UNLOCKED";
  const cleaned = String(status).trim().toUpperCase();
  return VALID_LOCK_STATUSES.includes(cleaned) ? cleaned : "UNLOCKED";
}

/**
 * Normalizes education input data supporting both camelCase and snake_case
 */
function normalizeEducationInput(data = {}) {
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
    verificationStatus: normalizeVerificationStatus(data.verificationStatus !== undefined ? data.verificationStatus : data.verification_status),
    lockStatus: normalizeLockStatus(data.lockStatus !== undefined ? data.lockStatus : data.lock_status),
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
 * Validates education payload for creation
 */
function validateCreateEducation(payload) {
  const errors = [];
  const normalized = normalizeEducationInput(payload);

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
 * Validates education payload for update
 */
function validateUpdateEducation(payload) {
  const errors = [];
  const normalized = normalizeEducationInput(payload);

  if (normalized.educationType && !VALID_EDUCATION_TYPES.includes(normalized.educationType)) {
    errors.push(`educationType must be one of: ${VALID_EDUCATION_TYPES.join(", ")}`);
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

module.exports = {
  VALID_EDUCATION_TYPES,
  VALID_VERIFICATION_STATUSES,
  VALID_LOCK_STATUSES,
  normalizeEducationType,
  normalizeVerificationStatus,
  normalizeLockStatus,
  normalizeEducationInput,
  validateCreateEducation,
  validateUpdateEducation
};

