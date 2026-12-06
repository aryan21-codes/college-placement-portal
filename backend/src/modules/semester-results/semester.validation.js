const STRICT_SEMESTER_REGEX = /^(\d+)(st|nd|rd|th)?$/i;

function getExpectedOrdinalSuffix(num) {
  if (num === 1) return "st";
  if (num === 2) return "nd";
  if (num === 3) return "rd";
  return "th";
}

/**
 * Strictly parses a semester number from integer numbers, numeric strings ("3"),
 * or valid ordinal strings ("3rd") within 1..12.
 * Returns undefined for omitted/empty values, or NaN for malformed/out-of-range inputs.
 */
function parseSemesterField(raw) {
  if (raw === undefined || raw === null) return undefined;

  if (typeof raw === "number") {
    return Number.isInteger(raw) && raw >= 1 && raw <= 12 ? raw : NaN;
  }

  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (trimmed === "") return undefined;

    const match = trimmed.match(STRICT_SEMESTER_REGEX);
    if (!match) return NaN;

    const num = Number.parseInt(match[1], 10);
    if (!Number.isInteger(num) || num < 1 || num > 12) return NaN;

    if (match[2] && match[2].toLowerCase() !== getExpectedOrdinalSuffix(num)) {
      return NaN;
    }

    return num;
  }

  return NaN;
}

/**
 * Resolves the raw semester input key across camelCase and snake_case fields.
 */
function extractRawSemester(data = {}) {
  if (data.semesterNumber !== undefined) return data.semesterNumber;
  if (data.semester_number !== undefined) return data.semester_number;
  return data.semester;
}

/**
 * Strictly parses an SGPA/CGPA field without silently coercing null, empty strings,
 * booleans, or non-numeric types to 0.
 * Returns undefined when omitted, null when explicitly null, finite number when numeric,
 * or NaN for invalid inputs (e.g., "", "   ", "abc", true, {}).
 */
function parseGpaField(raw) {
  if (raw === undefined) return undefined;
  if (raw === null) return null;

  if (typeof raw === "number") {
    return Number.isFinite(raw) ? raw : NaN;
  }

  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (trimmed === "") return NaN;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : NaN;
  }

  return NaN;
}

/**
 * Normalizes semester result input data for CREATE (POST) operations.
 * Defaults backlogs to 0 if omitted.
 */
function normalizeSemesterCreateInput(data = {}) {
  const rawSemester = extractRawSemester(data);
  const semesterVal = parseSemesterField(rawSemester);

  return {
    educationId: data.educationId || data.education_id,
    semester: semesterVal,
    semesterNumber: semesterVal,
    sgpa: parseGpaField(data.sgpa),
    cgpa: parseGpaField(data.cgpa),
    ongoingBacklogs:
      data.ongoingBacklogs !== undefined
        ? Number(data.ongoingBacklogs)
        : (data.ongoing_backlogs !== undefined ? Number(data.ongoing_backlogs) : 0),
    totalBacklogs:
      data.totalBacklogs !== undefined
        ? Number(data.totalBacklogs)
        : (data.total_backlogs !== undefined ? Number(data.total_backlogs) : 0)
  };
}

/**
 * Normalizes semester result input data for UPDATE (PUT) operations.
 * ONLY normalizes fields that are explicitly provided.
 * Preserves explicit null for nullable SGPA/CGPA and leaves omitted fields undefined.
 */
function normalizeSemesterUpdateInput(data = {}) {
  const normalized = {};

  if (data.educationId !== undefined || data.education_id !== undefined) {
    normalized.educationId = data.educationId || data.education_id;
  }
  if (data.semesterNumber !== undefined || data.semester_number !== undefined || data.semester !== undefined) {
    const rawSemester = extractRawSemester(data);
    const parsed = parseSemesterField(rawSemester);
    const semesterVal = parsed === undefined ? NaN : parsed;
    normalized.semester = semesterVal;
    normalized.semesterNumber = semesterVal;
  }
  if (data.sgpa !== undefined) {
    normalized.sgpa = parseGpaField(data.sgpa);
  }
  if (data.cgpa !== undefined) {
    normalized.cgpa = parseGpaField(data.cgpa);
  }
  if (data.ongoingBacklogs !== undefined || data.ongoing_backlogs !== undefined) {
    const val = data.ongoingBacklogs !== undefined ? data.ongoingBacklogs : data.ongoing_backlogs;
    normalized.ongoingBacklogs = val !== null ? Number(val) : 0;
  }
  if (data.totalBacklogs !== undefined || data.total_backlogs !== undefined) {
    const val = data.totalBacklogs !== undefined ? data.totalBacklogs : data.total_backlogs;
    normalized.totalBacklogs = val !== null ? Number(val) : 0;
  }

  return normalized;
}

/**
 * Validates a single semester result payload for creation
 */
function validateCreateSemesterResult(payload = {}) {
  const errors = [];
  const normalized = normalizeSemesterCreateInput(payload);

  if (!normalized.educationId) {
    errors.push("educationId is required");
  }

  if (normalized.semesterNumber === undefined) {
    errors.push("semester is required and must be an integer");
  } else if (
    isNaN(normalized.semesterNumber) ||
    !Number.isInteger(normalized.semesterNumber) ||
    normalized.semesterNumber < 1 ||
    normalized.semesterNumber > 12
  ) {
    errors.push("semester must be an integer between 1 and 12");
  }

  if (normalized.sgpa === undefined || normalized.sgpa === null || Number.isNaN(normalized.sgpa)) {
    errors.push("sgpa is required and must be a number");
  } else if (normalized.sgpa < 0 || normalized.sgpa > 10) {
    errors.push("sgpa must be between 0.0 and 10.0");
  }

  if (normalized.cgpa === undefined || normalized.cgpa === null || Number.isNaN(normalized.cgpa)) {
    errors.push("cgpa is required and must be a number");
  } else if (normalized.cgpa < 0 || normalized.cgpa > 10) {
    errors.push("cgpa must be between 0.0 and 10.0");
  }

  if (isNaN(normalized.ongoingBacklogs) || normalized.ongoingBacklogs < 0) {
    errors.push("ongoingBacklogs must be a non-negative integer");
  }

  if (isNaN(normalized.totalBacklogs) || normalized.totalBacklogs < 0) {
    errors.push("totalBacklogs must be a non-negative integer");
  }

  return {
    isValid: errors.length === 0,
    errors,
    data: normalized
  };
}

/**
 * Validates semester update payload
 */
function validateUpdateSemesterResult(payload = {}) {
  const errors = [];
  const normalized = normalizeSemesterUpdateInput(payload);

  if (normalized.semesterNumber !== undefined) {
    if (isNaN(normalized.semesterNumber) || !Number.isInteger(normalized.semesterNumber) || normalized.semesterNumber < 1 || normalized.semesterNumber > 12) {
      errors.push("semester must be an integer between 1 and 12");
    }
  }

  if (normalized.sgpa !== undefined && normalized.sgpa !== null) {
    if (Number.isNaN(normalized.sgpa) || normalized.sgpa < 0 || normalized.sgpa > 10) {
      errors.push("sgpa must be between 0.0 and 10.0");
    }
  }

  if (normalized.cgpa !== undefined && normalized.cgpa !== null) {
    if (Number.isNaN(normalized.cgpa) || normalized.cgpa < 0 || normalized.cgpa > 10) {
      errors.push("cgpa must be between 0.0 and 10.0");
    }
  }

  if (normalized.ongoingBacklogs !== undefined && (isNaN(normalized.ongoingBacklogs) || normalized.ongoingBacklogs < 0)) {
    errors.push("ongoingBacklogs must be a non-negative integer");
  }

  if (normalized.totalBacklogs !== undefined && (isNaN(normalized.totalBacklogs) || normalized.totalBacklogs < 0)) {
    errors.push("totalBacklogs must be a non-negative integer");
  }

  return {
    isValid: errors.length === 0,
    errors,
    data: normalized
  };
}

/**
 * Validates bulk semester results payload
 * Accepts: { educationId: "...", results: [...] } or array of results
 */
function validateBulkSemesterResults(payload = {}) {
  const errors = [];
  let educationId = payload?.educationId || payload?.education_id;
  const list = Array.isArray(payload) ? payload : (payload?.results || payload?.semesters || []);

  if (!Array.isArray(list) || list.length === 0) {
    errors.push("At least one semester result must be provided in 'results' or as an array");
    return { isValid: false, errors, data: [] };
  }

  if (!educationId && list.length > 0) {
    educationId = list[0].educationId || list[0].education_id;
  }

  if (!educationId) {
    errors.push("educationId is required");
  }

  const seenSemesters = new Set();
  const validItems = [];

  for (let i = 0; i < list.length; i++) {
    const rawItem = { ...list[i] };
    const rowNumber = i + 1;
    const rowEducationId = rawItem.educationId || rawItem.education_id;

    if (rowEducationId && educationId && rowEducationId !== educationId) {
      errors.push(`Row ${rowNumber}: Conflicting educationId '${rowEducationId}', expected '${educationId}'`);
    }

    if (!rawItem.educationId && !rawItem.education_id && educationId) {
      rawItem.educationId = educationId;
    }

    const rawSem = extractRawSemester(rawItem);
    const sem = parseSemesterField(rawSem);
    if (sem !== undefined && !isNaN(sem)) {
      if (seenSemesters.has(sem)) {
        errors.push(`Row ${rowNumber}: Duplicate semester number ${sem} in bulk request`);
      } else {
        seenSemesters.add(sem);
      }
    }

    const itemValidation = validateCreateSemesterResult(rawItem);
    if (!itemValidation.isValid) {
      errors.push(`Row ${rowNumber} (Semester ${rawSem || rowNumber}): ${itemValidation.errors.join("; ")}`);
    } else {
      validItems.push(itemValidation.data);
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    data: validItems,
    educationId
  };
}

/**
 * Formats a Prisma SemesterResult record for API responses
 */
function formatSemesterResponse(record) {
  if (!record) return null;
  const semNum = record.semesterNumber !== undefined ? record.semesterNumber : record.semester;
  return {
    id: record.id,
    educationId: record.educationId,
    education_id: record.educationId,
    semesterNumber: semNum,
    semester_number: semNum,
    semester: semNum,
    semesterLabel: `${semNum}${semNum === 1 ? "st" : semNum === 2 ? "nd" : semNum === 3 ? "rd" : "th"} Semester`,
    sgpa: record.sgpa,
    cgpa: record.cgpa,
    ongoingBacklogs: record.ongoingBacklogs,
    ongoing_backlogs: record.ongoingBacklogs,
    totalBacklogs: record.totalBacklogs,
    total_backlogs: record.totalBacklogs,
    status: record.ongoingBacklogs > 0 ? "Failed" : "Passed",
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    documents: record.documents || [],
    education: record.education
  };
}

module.exports = {
  parseSemesterField,
  parseGpaField,
  normalizeSemesterCreateInput,
  normalizeSemesterUpdateInput,
  normalizeSemesterInput: normalizeSemesterCreateInput,
  validateCreateSemesterResult,
  validateUpdateSemesterResult,
  validateBulkSemesterResults,
  formatSemesterResponse
};
