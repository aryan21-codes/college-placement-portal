/**
 * Normalizes semester result input data for CREATE (POST) operations.
 * Defaults backlogs to 0 if omitted.
 */
function normalizeSemesterCreateInput(data = {}) {
  return {
    educationId: data.educationId || data.education_id,
    semester: data.semester !== undefined ? Number(data.semester) : undefined,
    sgpa: data.sgpa !== undefined ? Number(data.sgpa) : undefined,
    cgpa: data.cgpa !== undefined ? Number(data.cgpa) : undefined,
    ongoingBacklogs: data.ongoingBacklogs !== undefined ? Number(data.ongoingBacklogs) : (data.ongoing_backlogs !== undefined ? Number(data.ongoing_backlogs) : 0),
    totalBacklogs: data.totalBacklogs !== undefined ? Number(data.totalBacklogs) : (data.total_backlogs !== undefined ? Number(data.total_backlogs) : 0)
  };
}

/**
 * Normalizes semester result input data for UPDATE (PUT) operations.
 * ONLY normalizes fields that are explicitly provided.
 * Does NOT default backlogs to 0 so existing DB values are preserved.
 */
function normalizeSemesterUpdateInput(data = {}) {
  const normalized = {};

  if (data.educationId !== undefined || data.education_id !== undefined) {
    normalized.educationId = data.educationId || data.education_id;
  }
  if (data.semester !== undefined) {
    normalized.semester = Number(data.semester);
  }
  if (data.sgpa !== undefined) {
    normalized.sgpa = Number(data.sgpa);
  }
  if (data.cgpa !== undefined) {
    normalized.cgpa = Number(data.cgpa);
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
function validateCreateSemesterResult(payload) {
  const errors = [];
  const normalized = normalizeSemesterCreateInput(payload);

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
  const normalized = normalizeSemesterUpdateInput(payload);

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
  let educationId = payload?.educationId || payload?.education_id;
  const list = Array.isArray(payload) ? payload : (payload?.results || payload?.semesters || []);

  if (!Array.isArray(list) || list.length === 0) {
    errors.push("At least one semester result must be provided in 'results' or as an array");
    return { isValid: false, errors, data: [] };
  }

  // If top-level educationId is missing, check if first item has it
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

    // Check for conflicting education IDs across rows or mismatch with top-level educationId
    if (rowEducationId && educationId && rowEducationId !== educationId) {
      errors.push(`Row ${rowNumber}: Conflicting educationId '${rowEducationId}', expected '${educationId}'`);
    }

    if (!rawItem.educationId && !rawItem.education_id && educationId) {
      rawItem.educationId = educationId;
    }

    // Check for duplicate semester numbers within the same bulk payload
    const sem = rawItem.semester !== undefined ? Number(rawItem.semester) : undefined;
    if (sem !== undefined && !isNaN(sem)) {
      if (seenSemesters.has(sem)) {
        errors.push(`Row ${rowNumber}: Duplicate semester number ${sem} in bulk request`);
      } else {
        seenSemesters.add(sem);
      }
    }

    const itemValidation = validateCreateSemesterResult(rawItem);
    if (!itemValidation.isValid) {
      errors.push(`Row ${rowNumber} (Semester ${rawItem.semester || rowNumber}): ${itemValidation.errors.join("; ")}`);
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

module.exports = {
  normalizeSemesterCreateInput,
  normalizeSemesterUpdateInput,
  // Backwards compatibility alias
  normalizeSemesterInput: normalizeSemesterCreateInput,
  validateCreateSemesterResult,
  validateUpdateSemesterResult,
  validateBulkSemesterResults
};
