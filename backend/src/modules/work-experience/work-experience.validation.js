const { z } = require("zod");
const ApiError = require("../../utils/ApiError");

/**
 * Normalizes input object accepting both camelCase and snake_case properties.
 */
function normalizeWorkExperienceInput(data = {}) {
  const normalized = {};

  if (data.companyName !== undefined || data.company_name !== undefined) {
    normalized.companyName = (data.companyName !== undefined ? data.companyName : data.company_name)?.toString().trim();
  }

  if (data.companySector !== undefined || data.company_sector !== undefined) {
    normalized.companySector = (data.companySector !== undefined ? data.companySector : data.company_sector)?.toString().trim();
  }

  if (data.jobTitle !== undefined || data.job_title !== undefined) {
    normalized.jobTitle = (data.jobTitle !== undefined ? data.jobTitle : data.job_title)?.toString().trim();
  }

  if (data.jobLocation !== undefined || data.job_location !== undefined) {
    normalized.jobLocation = (data.jobLocation !== undefined ? data.jobLocation : data.job_location)?.toString().trim();
  }

  if (data.positionType !== undefined || data.position_type !== undefined) {
    normalized.positionType = (data.positionType !== undefined ? data.positionType : data.position_type)?.toString().trim();
  }

  if (data.jobFunction !== undefined || data.job_function !== undefined) {
    normalized.jobFunction = (data.jobFunction !== undefined ? data.jobFunction : data.job_function)?.toString().trim();
  }

  if (data.tags !== undefined) {
    if (Array.isArray(data.tags)) {
      normalized.tags = data.tags.map((t) => t?.toString().trim()).filter(Boolean);
    } else if (typeof data.tags === "string") {
      normalized.tags = data.tags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
    } else {
      normalized.tags = [];
    }
  }

  if (data.startDate !== undefined || data.start_date !== undefined) {
    normalized.startDate = data.startDate !== undefined ? data.startDate : data.start_date;
  }

  if (data.endDate !== undefined || data.end_date !== undefined) {
    normalized.endDate = data.endDate !== undefined ? data.endDate : data.end_date;
  }

  if (data.isCurrent !== undefined || data.is_current !== undefined) {
    const rawCurrent = data.isCurrent !== undefined ? data.isCurrent : data.is_current;
    normalized.isCurrent = rawCurrent === true || rawCurrent === "true" || rawCurrent === 1 || rawCurrent === "1";
  }

  if (data.salaryStipendRange !== undefined || data.salary_stipend_range !== undefined) {
    normalized.salaryStipendRange = (data.salaryStipendRange !== undefined ? data.salaryStipendRange : data.salary_stipend_range)?.toString().trim();
  }

  if (data.description !== undefined) {
    normalized.description = data.description !== null ? data.description.toString().trim() : null;
  }

  return normalized;
}

/**
 * Validates create experience payload with business rules.
 */
function validateCreateWorkExperience(rawPayload) {
  const errors = [];
  const normalized = normalizeWorkExperienceInput(rawPayload);

  if (!normalized.companyName) {
    errors.push({ field: "company_name", message: "Company name is required" });
  }

  if (!normalized.companySector) {
    errors.push({ field: "company_sector", message: "Company sector is required" });
  }

  if (!normalized.jobTitle) {
    errors.push({ field: "job_title", message: "Job title is required" });
  }

  if (!normalized.jobLocation) {
    errors.push({ field: "job_location", message: "Job location is required" });
  }

  if (!normalized.positionType) {
    errors.push({ field: "position_type", message: "Position type is required" });
  }

  if (!normalized.jobFunction) {
    errors.push({ field: "job_function", message: "Job function is required" });
  }

  if (!normalized.salaryStipendRange) {
    errors.push({ field: "salary_stipend_range", message: "Salary/Stipend range is required" });
  }

  // Validate start date
  if (!normalized.startDate) {
    errors.push({ field: "start_date", message: "Start date is required" });
  } else {
    const start = new Date(normalized.startDate);
    if (isNaN(start.getTime())) {
      errors.push({ field: "start_date", message: "Start date must be a valid date" });
    }
  }

  // Handle conditional end date rules
  const isCurrent = Boolean(normalized.isCurrent);
  normalized.isCurrent = isCurrent;

  if (isCurrent) {
    normalized.endDate = null;
  } else {
    if (!normalized.endDate) {
      errors.push({ field: "end_date", message: "End date is required when not currently working here" });
    } else {
      const end = new Date(normalized.endDate);
      if (isNaN(end.getTime())) {
        errors.push({ field: "end_date", message: "End date must be a valid date" });
      } else if (normalized.startDate) {
        const start = new Date(normalized.startDate);
        if (!isNaN(start.getTime()) && end < start) {
          errors.push({ field: "end_date", message: "End date must be greater than or equal to start date" });
        }
      }
    }
  }

  if (!normalized.tags) {
    normalized.tags = [];
  }

  return {
    isValid: errors.length === 0,
    errors,
    data: normalized
  };
}

/**
 * Validates update experience payload with business rules.
 */
function validateUpdateWorkExperience(rawPayload, existingRecord = null) {
  const errors = [];
  const normalized = normalizeWorkExperienceInput(rawPayload);

  if (normalized.companyName !== undefined && !normalized.companyName) {
    errors.push({ field: "company_name", message: "Company name cannot be empty" });
  }

  if (normalized.companySector !== undefined && !normalized.companySector) {
    errors.push({ field: "company_sector", message: "Company sector cannot be empty" });
  }

  if (normalized.jobTitle !== undefined && !normalized.jobTitle) {
    errors.push({ field: "job_title", message: "Job title cannot be empty" });
  }

  if (normalized.jobLocation !== undefined && !normalized.jobLocation) {
    errors.push({ field: "job_location", message: "Job location cannot be empty" });
  }

  if (normalized.positionType !== undefined && !normalized.positionType) {
    errors.push({ field: "position_type", message: "Position type cannot be empty" });
  }

  if (normalized.jobFunction !== undefined && !normalized.jobFunction) {
    errors.push({ field: "job_function", message: "Job function cannot be empty" });
  }

  if (normalized.salaryStipendRange !== undefined && !normalized.salaryStipendRange) {
    errors.push({ field: "salary_stipend_range", message: "Salary/Stipend range cannot be empty" });
  }

  // Validate start date if provided
  let effectiveStartDate = existingRecord ? new Date(existingRecord.startDate) : null;
  if (normalized.startDate !== undefined) {
    const parsedStart = new Date(normalized.startDate);
    if (isNaN(parsedStart.getTime())) {
      errors.push({ field: "start_date", message: "Start date must be a valid date" });
    } else {
      effectiveStartDate = parsedStart;
    }
  }

  // Effective current status
  const effectiveIsCurrent = normalized.isCurrent !== undefined
    ? Boolean(normalized.isCurrent)
    : (existingRecord ? Boolean(existingRecord.isCurrent) : false);

  if (effectiveIsCurrent) {
    normalized.endDate = null;
  } else {
    // If not current, determine effective end date
    let effectiveEndDate = existingRecord ? (existingRecord.endDate ? new Date(existingRecord.endDate) : null) : null;
    if (normalized.endDate !== undefined) {
      if (normalized.endDate === null || normalized.endDate === "") {
        effectiveEndDate = null;
      } else {
        const parsedEnd = new Date(normalized.endDate);
        if (isNaN(parsedEnd.getTime())) {
          errors.push({ field: "end_date", message: "End date must be a valid date" });
        } else {
          effectiveEndDate = parsedEnd;
        }
      }
    }

    if (!effectiveEndDate) {
      errors.push({ field: "end_date", message: "End date is required when not currently working here" });
    } else if (effectiveStartDate && !isNaN(effectiveStartDate.getTime()) && effectiveEndDate < effectiveStartDate) {
      errors.push({ field: "end_date", message: "End date must be greater than or equal to start date" });
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    data: normalized
  };
}

/**
 * Formats database experience record to include both camelCase and snake_case properties
 * for seamless integration with any frontend convention.
 */
function formatWorkExperienceResponse(record) {
  if (!record) return null;

  const formatDate = (date) => {
    if (!date) return null;
    if (typeof date === "string") return date.split("T")[0];
    if (date instanceof Date && !isNaN(date.getTime())) {
      return date.toISOString().split("T")[0];
    }
    return null;
  };

  const startDateFormatted = formatDate(record.startDate);
  const endDateFormatted = record.isCurrent ? null : formatDate(record.endDate);

  return {
    id: record.id,
    student_id: record.studentId,
    studentId: record.studentId,
    company_name: record.companyName,
    companyName: record.companyName,
    company_sector: record.companySector,
    companySector: record.companySector,
    job_title: record.jobTitle,
    jobTitle: record.jobTitle,
    job_location: record.jobLocation,
    jobLocation: record.jobLocation,
    position_type: record.positionType,
    positionType: record.positionType,
    job_function: record.jobFunction,
    jobFunction: record.jobFunction,
    tags: Array.isArray(record.tags) ? record.tags : [],
    start_date: startDateFormatted,
    startDate: startDateFormatted,
    end_date: endDateFormatted,
    endDate: endDateFormatted,
    is_current: Boolean(record.isCurrent),
    isCurrent: Boolean(record.isCurrent),
    salary_stipend_range: record.salaryStipendRange,
    salaryStipendRange: record.salaryStipendRange,
    description: record.description ?? null,
    created_at: record.createdAt,
    createdAt: record.createdAt,
    updated_at: record.updatedAt,
    updatedAt: record.updatedAt
  };
}

module.exports = {
  normalizeWorkExperienceInput,
  validateCreateWorkExperience,
  validateUpdateWorkExperience,
  formatWorkExperienceResponse
};
