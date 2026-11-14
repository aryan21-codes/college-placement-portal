/**
 * Normalizes semester result input data supporting both camelCase and snake_case
 */
function normalizeSemesterInput(data = {}) {
  let semesterVal = data.semester !== undefined ? data.semester : (data.semesterNumber !== undefined ? data.semesterNumber : data.semester_number);
  if (typeof semesterVal === "string") {
    const match = semesterVal.match(/\d+/);
    semesterVal = match ? parseInt(match[0], 10) : Number(semesterVal);
  } else if (semesterVal !== undefined) {
    semesterVal = Number(semesterVal);
  }

  return {
    educationId: data.educationId || data.education_id,
    semester: semesterVal,
    semesterNumber: semesterVal,
    sgpa: data.sgpa !== undefined && data.sgpa !== "" ? Number(data.sgpa) : undefined,
    cgpa: data.cgpa !== undefined && data.cgpa !== "" ? Number(data.cgpa) : undefined,
    ongoingBacklogs: data.ongoingBacklogs !== undefined ? Number(data.ongoingBacklogs) : (data.ongoing_backlogs !== undefined ? Number(data.ongoing_backlogs) : 0),
    totalBacklogs: data.totalBacklogs !== undefined ? Number(data.totalBacklogs) : (data.total_backlogs !== undefined ? Number(data.total_backlogs) : 0)
  };
}

/**
 * Validates a single semester result payload
 */
function validateCreateSemesterResult(payload) {
  const errors = [];
  const normalized = normalizeSemesterInput(payload);

  if (!normalized.educationId) {
    errors.push("educationId is required");
  }

  if (normalized.semester === undefined || isNaN(normalized.semester)) {
    errors.push("semester is required and must be an integer");
  } else if (!Number.isInteger(normalized.semester) || normalized.semester < 1 || normalized.semester > 12) {
    errors.push("semester must be an integer between 1 and 12");
  }

  if (normalized.sgpa === undefined || isNaN(normalized.sgpa)) {
    errors.push("sgpa is required and must be a number");
  } else if (normalized.sgpa < 0 || normalized.sgpa > 10) {
    errors.push("sgpa must be between 0.0 and 10.0");
  }

  if (normalized.cgpa === undefined || isNaN(normalized.cgpa)) {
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
function validateUpdateSemesterResult(payload) {
  const errors = [];
  const normalized = normalizeSemesterInput(payload);

  if (normalized.semester !== undefined) {
    if (isNaN(normalized.semester) || !Number.isInteger(normalized.semester) || normalized.semester < 1 || normalized.semester > 12) {
      errors.push("semester must be an integer between 1 and 12");
    }
  }

  if (normalized.sgpa !== undefined) {
    if (isNaN(normalized.sgpa) || normalized.sgpa < 0 || normalized.sgpa > 10) {
      errors.push("sgpa must be between 0.0 and 10.0");
    }
  }

  if (normalized.cgpa !== undefined) {
    if (isNaN(normalized.cgpa) || normalized.cgpa < 0 || normalized.cgpa > 10) {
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
function validateBulkSemesterResults(payload) {
  const errors = [];
  const educationId = payload.educationId || payload.education_id;
  const list = Array.isArray(payload) ? payload : (payload.results || payload.semesters || []);

  if (!educationId && (!Array.isArray(payload) || list.length === 0 || (!list[0].educationId && !list[0].education_id))) {
    errors.push("educationId is required");
  }

  if (!Array.isArray(list) || list.length === 0) {
    errors.push("At least one semester result must be provided in 'results' or as an array");
    return { isValid: false, errors, data: [] };
  }

  const validItems = [];
  for (let i = 0; i < list.length; i++) {
    const rawItem = { ...list[i] };
    if (!rawItem.educationId && !rawItem.education_id && educationId) {
      rawItem.educationId = educationId;
    }
    const itemValidation = validateCreateSemesterResult(rawItem);
    if (!itemValidation.isValid) {
      errors.push(`Row ${i + 1} (Semester ${rawItem.semester || i + 1}): ${itemValidation.errors.join("; ")}`);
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
  const semNum = record.semesterNumber;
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
  normalizeSemesterInput,
  validateCreateSemesterResult,
  validateUpdateSemesterResult,
  validateBulkSemesterResults,
  formatSemesterResponse
};
