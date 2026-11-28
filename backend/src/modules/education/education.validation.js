const ApiError = require("../../utils/ApiError");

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

const VALID_VERIFICATION_STATUSES = Object.freeze(["PENDING", "VERIFIED", "REJECTED"]);
const VALID_LOCK_STATUSES = Object.freeze(["LOCKED", "UNLOCKED"]);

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
 * Maps normalized or raw education type to valid Prisma EducationType enum
 */
function mapToPrismaEducationType(type) {
  if (!type) return "UNDERGRADUATE";
  const upper = String(type).trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (upper === "10TH" || upper === "CLASS_10" || upper === "CLASS_10TH" || upper === "CLASS_X") return "CLASS_10";
  if (upper === "12TH" || upper === "CLASS_12" || upper === "CLASS_12TH" || upper === "CLASS_XII" || upper === "PUC") return "CLASS_12";
  if (upper === "CURRENT" || upper === "UNDERGRADUATE" || upper === "B.E." || upper === "BTECH" || upper === "BE") return "UNDERGRADUATE";
  if (upper === "POST_GRADUATION" || upper === "POSTGRADUATE" || upper === "MTECH" || upper === "MBA") return "POSTGRADUATE";
  if (upper === "DIPLOMA") return "DIPLOMA";
  return "UNDERGRADUATE";
}

/**
 * Parses currentSemester string or integer to integer for Prisma schema
 */
function parseSemesterNumber(val) {
  if (val === undefined || val === null || val === "") return null;
  if (typeof val === "number" && Number.isInteger(val)) return val;
  const match = String(val).match(/\d+/);
  return match ? parseInt(match[0], 10) : null;
}

/**
 * Normalizes and strictly validates verification status from string or boolean.
 * Rejects invalid status inputs with an ApiError instead of silently defaulting.
 */
function normalizeVerificationStatus(status, { isCreation = false } = {}) {
  if (status === undefined || status === null || status === "") {
    if (isCreation) return "PENDING";
    return undefined;
  }
  if (status === true || status === "true") return "VERIFIED";
  if (status === false || status === "false") return "PENDING";
  const cleaned = String(status).trim().toUpperCase();
  if (VALID_VERIFICATION_STATUSES.includes(cleaned)) {
    return cleaned;
  }
  throw ApiError.badRequest(
    `Invalid verification status: '${status}'. Must be one of: ${VALID_VERIFICATION_STATUSES.join(", ")}`,
    null,
    "INVALID_VERIFICATION_STATUS"
  );
}

/**
 * Normalizes and strictly validates lock status from string or boolean.
 * Rejects invalid status inputs with an ApiError instead of silently defaulting.
 */
function normalizeLockStatus(status, { isCreation = false } = {}) {
  if (status === undefined || status === null || status === "") {
    if (isCreation) return "UNLOCKED";
    return undefined;
  }
  if (status === true || status === "true") return "LOCKED";
  if (status === false || status === "false") return "UNLOCKED";
  const cleaned = String(status).trim().toUpperCase();
  if (VALID_LOCK_STATUSES.includes(cleaned)) {
    return cleaned;
  }
  throw ApiError.badRequest(
    `Invalid lock status: '${status}'. Must be one of: ${VALID_LOCK_STATUSES.join(", ")} (or boolean true/false)`,
    null,
    "INVALID_LOCK_STATUS"
  );
}

/**
 * Normalizes education input data for creation, applying defaults for new records
 */
function normalizeEducationCreateInput(data = {}) {
  const normalized = {
    studentId: data.studentId || data.student_id,
    institutionName: (data.institutionName !== undefined || data.institution_name !== undefined || data.institution !== undefined || data.college !== undefined)
      ? (data.institutionName || data.institution_name || data.institution || data.college || null)
      : null,
    boardOrUniversity: data.boardOrUniversity || data.board_or_university || data.board || data.university,
    degreeOrProgram: data.degreeOrProgram || data.degree_or_program || data.degree || data.program,
    department: data.department,
    branch: data.branch || data.branch_or_specialization || data.specialization || data.stream,
    educationType: normalizeEducationType(data.educationType || data.education_type || data.type),
    studyMode: data.studyMode || data.study_mode || data.education_mode || data.educationMode || "Full Time",
    startYear: data.startYear !== undefined ? Number(data.startYear) : (data.start_year !== undefined ? Number(data.start_year) : (data.admissionYear ? Number(data.admissionYear) : undefined)),
    endYear: data.endYear !== undefined ? Number(data.endYear) : (data.end_year !== undefined ? Number(data.end_year) : (data.graduationYear ? Number(data.graduationYear) : (data.passingYear ? Number(data.passingYear) : undefined))),
    marksObtained: data.marksObtained !== undefined ? Number(data.marksObtained) : (data.marks_obtained !== undefined ? Number(data.marks_obtained) : undefined),
    maxMarks: data.maxMarks !== undefined ? Number(data.maxMarks) : (data.max_marks !== undefined ? Number(data.max_marks) : (data.maximum_marks !== undefined ? Number(data.maximum_marks) : (data.maximumMarks !== undefined ? Number(data.maximumMarks) : undefined))),
    percentage: data.percentage !== undefined ? Number(data.percentage) : (data.cgpa_or_percentage !== undefined ? Number(data.cgpa_or_percentage) : undefined),
    cgpa: data.cgpa !== undefined ? Number(data.cgpa) : undefined,
    verificationStatus: (data.verificationStatus !== undefined || data.verification_status !== undefined)
      ? normalizeVerificationStatus(data.verificationStatus !== undefined ? data.verificationStatus : data.verification_status, { isCreation: true })
      : undefined,
    lockStatus: (data.lockStatus !== undefined || data.lock_status !== undefined || data.isLocked !== undefined)
      ? normalizeLockStatus(data.lockStatus !== undefined ? data.lockStatus : (data.lock_status !== undefined ? data.lock_status : data.isLocked), { isCreation: true })
      : undefined,
    verifiedById: data.verifiedById || data.verified_by_id,
    verified_by_id: data.verified_by_id,
    verifiedAt: data.verifiedAt || data.verified_at,
    verified_at: data.verified_at,
    verificationRemarks: data.verificationRemarks || data.verification_remarks,
    verification_remarks: data.verification_remarks,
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
 * Normalizes education input data strictly for partial updates.
 * Only properties explicitly present in data are transformed; omitted fields are NOT populated with defaults.
 */
function normalizeEducationUpdateInput(data = {}) {
  const normalized = {};

  if (data.studentId !== undefined || data.student_id !== undefined) {
    normalized.studentId = data.studentId || data.student_id;
  }
  if (data.institutionName !== undefined || data.institution_name !== undefined || data.institution !== undefined || data.college !== undefined) {
    normalized.institutionName = data.institutionName || data.institution_name || data.institution || data.college;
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
  if (data.branch !== undefined || data.branch_or_specialization !== undefined || data.specialization !== undefined || data.stream !== undefined) {
    normalized.branch = data.branch || data.branch_or_specialization || data.specialization || data.stream;
  }
  if (data.educationType !== undefined || data.education_type !== undefined || data.type !== undefined) {
    normalized.educationType = normalizeEducationType(data.educationType || data.education_type || data.type);
  }
  // Preserve omitted studyMode: do NOT default to "Full Time"
  if (data.studyMode !== undefined || data.study_mode !== undefined || data.education_mode !== undefined || data.educationMode !== undefined) {
    normalized.studyMode = data.studyMode || data.study_mode || data.education_mode || data.educationMode;
  }
  // Preserve omitted status: do NOT default
  if (data.status !== undefined || data.courseStatus !== undefined || data.course_status !== undefined) {
    normalized.status = data.status || data.courseStatus || data.course_status;
  }
  if (data.startYear !== undefined || data.start_year !== undefined || data.admissionYear !== undefined) {
    const raw = data.startYear !== undefined ? data.startYear : (data.start_year !== undefined ? data.start_year : data.admissionYear);
    normalized.startYear = Number(raw);
  }
  if (data.endYear !== undefined || data.end_year !== undefined || data.graduationYear !== undefined || data.passingYear !== undefined) {
    const raw = data.endYear !== undefined ? data.endYear : (data.end_year !== undefined ? data.end_year : (data.graduationYear || data.passingYear));
    normalized.endYear = Number(raw);
  }
  if (data.marksObtained !== undefined || data.marks_obtained !== undefined) {
    normalized.marksObtained = Number(data.marksObtained !== undefined ? data.marksObtained : data.marks_obtained);
  }
  if (data.maxMarks !== undefined || data.max_marks !== undefined || data.maximum_marks !== undefined || data.maximumMarks !== undefined) {
    const raw = data.maxMarks !== undefined ? data.maxMarks : (data.max_marks !== undefined ? data.max_marks : (data.maximum_marks ?? data.maximumMarks));
    normalized.maxMarks = Number(raw);
  }
  if (data.percentage !== undefined || data.cgpa_or_percentage !== undefined) {
    const raw = data.percentage !== undefined ? data.percentage : data.cgpa_or_percentage;
    normalized.percentage = Number(raw);
  }
  if (data.cgpa !== undefined) {
    normalized.cgpa = Number(data.cgpa);
  }
  if (data.institutionalRollNo !== undefined || data.institutional_roll_no !== undefined || data.roll_number !== undefined || data.rollNumber !== undefined) {
    normalized.institutionalRollNo = data.institutionalRollNo || data.institutional_roll_no || data.roll_number || data.rollNumber;
  }
  if (data.currentSemester !== undefined || data.current_semester !== undefined) {
    normalized.currentSemester = String(data.currentSemester !== undefined ? data.currentSemester : data.current_semester);
  }
  if (data.passoutBatch !== undefined || data.passout_batch !== undefined) {
    normalized.passoutBatch = Number(data.passoutBatch !== undefined ? data.passoutBatch : data.passout_batch);
  }

  // If user provided marksObtained & maxMarks in update without explicit percentage, compute it
  if (normalized.percentage === undefined && normalized.marksObtained !== undefined && normalized.maxMarks && normalized.maxMarks > 0) {
    normalized.percentage = Number(((normalized.marksObtained / normalized.maxMarks) * 100).toFixed(2));
  }

  if (data.verificationStatus !== undefined || data.verification_status !== undefined) {
    normalized.verificationStatus = normalizeVerificationStatus(
      data.verificationStatus !== undefined ? data.verificationStatus : data.verification_status,
      { isCreation: false }
    );
  }
  if (data.lockStatus !== undefined || data.lock_status !== undefined || data.isLocked !== undefined) {
    normalized.lockStatus = normalizeLockStatus(
      data.lockStatus !== undefined ? data.lockStatus : (data.lock_status !== undefined ? data.lock_status : data.isLocked),
      { isCreation: false }
    );
  }

  return normalized;
}

const normalizeEducationInput = normalizeEducationCreateInput;

/**
 * Maps normalized education data to Prisma Education create/update model payload
 */
function toPrismaEducationPayload(normalized, existing = null) {
  const type = mapToPrismaEducationType(normalized.educationType);
  const currentSemester = parseSemesterNumber(normalized.currentSemester);

  let status = "COMPLETED";
  if (type === "UNDERGRADUATE") {
    status = "PURSUING";
  }

  const payload = {
    type,
    status,
    institutionName: normalized.institutionName ? String(normalized.institutionName).trim() : null,
    boardOrUniversity: normalized.boardOrUniversity || null,
    degree: normalized.degreeOrProgram || null,
    department: normalized.department || null,
    branch: normalized.branch || null,
    educationMode: normalized.studyMode || null,
    startYear: normalized.startYear || null,
    endYear: normalized.endYear || null,
    rollNumber: normalized.institutionalRollNo || null,
    percentage: normalized.percentage !== undefined ? normalized.percentage : null,
    cgpa: normalized.cgpa !== undefined ? normalized.cgpa : null,
    marksObtained: normalized.marksObtained !== undefined ? normalized.marksObtained : null,
    maximumMarks: normalized.maxMarks !== undefined ? normalized.maxMarks : null,
    currentSemester: currentSemester !== null ? currentSemester : null
  };

  return payload;
}

/**
 * Formats a Prisma Education record to include both Prisma fields and frontend alias keys
 */
function formatEducationResponse(record) {
  if (!record) return null;
  const isVerified = record.verificationStatus === "VERIFIED";
  const isLocked = Boolean(record.isLocked);

  return {
    id: record.id,
    studentId: record.studentId,
    student_id: record.studentId,
    type: record.type,
    educationType: record.type,
    education_type: record.type,
    status: record.status,
    courseStatus: record.status,
    institutionName: record.institutionName,
    institution_name: record.institutionName,
    boardOrUniversity: record.boardOrUniversity,
    board_or_university: record.boardOrUniversity,
    degree: record.degree,
    degreeOrProgram: record.degree,
    degree_or_program: record.degree,
    department: record.department,
    branch: record.branch,
    educationMode: record.educationMode,
    studyMode: record.educationMode || "Full Time",
    study_mode: record.educationMode || "Full Time",
    startYear: record.startYear,
    start_year: record.startYear,
    endYear: record.endYear,
    end_year: record.endYear,
    rollNumber: record.rollNumber,
    institutionalRollNo: record.rollNumber,
    institutional_roll_no: record.rollNumber,
    percentage: record.percentage,
    cgpa: record.cgpa,
    marksObtained: record.marksObtained,
    marks_obtained: record.marksObtained,
    maximumMarks: record.maximumMarks,
    maxMarks: record.maximumMarks,
    max_marks: record.maximumMarks,
    currentSemester: record.currentSemester ? `${record.currentSemester}th Semester` : null,
    current_semester: record.currentSemester,
    passoutBatch: record.endYear || null,
    verificationStatus: record.verificationStatus,
    verification_status: record.verificationStatus,
    isVerified,
    isLocked,
    lockStatus: isLocked ? "LOCKED" : "UNLOCKED",
    lock_status: isLocked ? "LOCKED" : "UNLOCKED",
    verifiedById: record.verifiedById,
    verifiedAt: record.verifiedAt,
    verificationRemarks: record.verificationRemarks,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    semesterResults: Array.isArray(record.semesterResults)
      ? record.semesterResults.map((s) => ({
          id: s.id,
          educationId: s.educationId,
          education_id: s.educationId,
          semesterNumber: s.semesterNumber,
          semester_number: s.semesterNumber,
          semester: s.semesterNumber,
          sgpa: s.sgpa,
          cgpa: s.cgpa,
          ongoingBacklogs: s.ongoingBacklogs,
          ongoing_backlogs: s.ongoingBacklogs,
          totalBacklogs: s.totalBacklogs,
          total_backlogs: s.totalBacklogs,
          createdAt: s.createdAt,
          updatedAt: s.updatedAt,
          documents: s.documents || []
        }))
      : undefined,
    documents: Array.isArray(record.documents) ? record.documents : undefined,
    student: record.student
  };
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

  if (normalized.institutionName !== undefined && normalized.institutionName !== null) {
    if (typeof normalized.institutionName !== "string") {
      errors.push("institutionName must be a string");
    }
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
  const normalized = normalizeEducationUpdateInput(payload);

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
  mapToPrismaEducationType,
  parseSemesterNumber,
  normalizeVerificationStatus,
  normalizeLockStatus,
  normalizeEducationInput,
  normalizeEducationCreateInput,
  normalizeEducationUpdateInput,
  toPrismaEducationPayload,
  formatEducationResponse,
  validateCreateEducation,
  validateUpdateEducation
};
