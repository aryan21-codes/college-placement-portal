const defaultPrisma = require("../../config/prisma");
const ApiError = require("../../utils/ApiError");
const { recordAuditLog } = require("../../utils/audit");
const { hashPassword } = require("../../utils/password");
const { assertCollegeAccess } = require("../../middleware/role.middleware");
const contactVerificationService = require("../contact-verification/contact-verification.service");
const {
  ALLOWED_GENDERS,
  RESTRICTED_STUDENT_SELF_EDIT_KEYS
} = require("./student.validation");

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function formatDateOnly(dateValue) {
  if (!dateValue) {
    return null;
  }
  const date = dateValue instanceof Date ? dateValue : new Date(dateValue);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return date.toISOString().slice(0, 10);
}

function parseStrictDateOfBirth(rawValue) {
  const trimmed = String(rawValue).trim();
  if (!DATE_ONLY_REGEX.test(trimmed)) {
    throw ApiError.badRequest(
      "Date of birth must be in YYYY-MM-DD format",
      null,
      "INVALID_DATE_OF_BIRTH"
    );
  }

  const parsed = new Date(`${trimmed}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== trimmed) {
    throw ApiError.badRequest("Invalid calendar date for date of birth", null, "INVALID_DATE_OF_BIRTH");
  }

  const now = new Date();
  if (parsed >= now) {
    throw ApiError.badRequest("Date of birth must be in the past", null, "INVALID_DATE_OF_BIRTH");
  }

  const ageYears = (now.getTime() - parsed.getTime()) / (365.25 * 24 * 60 * 60 * 1000);
  if (ageYears < 14 || ageYears > 100) {
    throw ApiError.badRequest(
      "Student date of birth must correspond to an age between 14 and 100 years",
      null,
      "INVALID_DATE_OF_BIRTH"
    );
  }

  return { normalized: trimmed, dbDate: parsed };
}

/**
 * Single source of truth for Module 2 field editability, verification, and lock defaults.
 */
const PROFILE_FIELD_POLICIES = Object.freeze({
  FULL_NAME: {
    label: "Full name",
    editableByStudent: false,
    requestRequired: true,
    requiresSupportingDocument: true,
    defaultStatus: {
      isVerified: false,
      isLocked: false,
      verificationSource: "NONE",
      allowChangeRequest: true
    },
    extractValue: (student) => student.name ?? null,
    parseAndValidateValue: (raw) => {
      const normalized = String(raw ?? "").trim().replace(/\s+/g, " ");
      if (normalized.length < 2 || normalized.length > 120) {
        throw ApiError.badRequest("Full name must be between 2 and 120 characters", null, "INVALID_FULL_NAME");
      }
      return { normalized, studentData: { name: normalized }, userData: {} };
    }
  },
  DATE_OF_BIRTH: {
    label: "Date of birth",
    editableByStudent: false,
    requestRequired: true,
    requiresSupportingDocument: false,
    defaultStatus: {
      isVerified: false,
      isLocked: false,
      verificationSource: "NONE",
      allowChangeRequest: true
    },
    extractValue: (student) => formatDateOnly(student.dateOfBirth),
    parseAndValidateValue: (raw) => {
      const { normalized, dbDate } = parseStrictDateOfBirth(raw);
      return { normalized, studentData: { dateOfBirth: dbDate }, userData: {} };
    }
  },
  GENDER: {
    label: "Gender",
    editableByStudent: false,
    requestRequired: true,
    requiresSupportingDocument: false,
    defaultStatus: {
      isVerified: false,
      isLocked: false,
      verificationSource: "NONE",
      allowChangeRequest: true
    },
    extractValue: (student) => student.gender ?? null,
    parseAndValidateValue: (raw) => {
      const normalized = String(raw ?? "").trim().toUpperCase();
      if (!ALLOWED_GENDERS.includes(normalized)) {
        throw ApiError.badRequest(
          `Gender must be one of: ${ALLOWED_GENDERS.join(", ")}`,
          null,
          "INVALID_GENDER"
        );
      }
      return { normalized, studentData: { gender: normalized }, userData: {} };
    }
  },
  COLLEGE: {
    label: "College",
    editableByStudent: false,
    requestRequired: false,
    requiresSupportingDocument: false,
    defaultStatus: {
      isVerified: true,
      isLocked: true,
      verificationSource: "COLLEGE_POLICY",
      allowChangeRequest: false
    },
    extractValue: (student) => student.collegeId ?? null,
    parseAndValidateValue: (raw) => {
      const normalized = String(raw ?? "").trim();
      return { normalized, studentData: { collegeId: normalized }, userData: {} };
    }
  },
  PHONE_NUMBER: {
    label: "Phone number",
    editableByStudent: true,
    requestRequired: false,
    requiresSupportingDocument: false,
    defaultStatus: {
      isVerified: false,
      isLocked: false,
      verificationSource: "NONE",
      allowChangeRequest: false
    },
    extractValue: (student) => student.phoneNumber ?? null,
    parseAndValidateValue: (raw) => {
      const normalized = String(raw ?? "").trim();
      return { normalized, studentData: { phoneNumber: normalized }, userData: {} };
    }
  },
  PRIMARY_EMAIL: {
    label: "Primary email",
    editableByStudent: false,
    policyControlled: true,
    requestRequired: false,
    requiresSupportingDocument: false,
    defaultStatus: {
      isVerified: true,
      isLocked: true,
      verificationSource: "COLLEGE_POLICY",
      allowChangeRequest: false
    },
    extractValue: (_student, user) => user?.email ?? null,
    parseAndValidateValue: (raw) => {
      const normalized = String(raw ?? "").trim().toLowerCase();
      if (!EMAIL_REGEX.test(normalized)) {
        throw ApiError.badRequest("Valid primary email address is required", null, "INVALID_EMAIL");
      }
      return { normalized, studentData: {}, userData: { email: normalized } };
    }
  },
  PERSONAL_EMAIL: {
    label: "Personal email",
    editableByStudent: true,
    requestRequired: false,
    requiresSupportingDocument: false,
    defaultStatus: {
      isVerified: false,
      isLocked: false,
      verificationSource: "NONE",
      allowChangeRequest: false
    },
    extractValue: (student) => student.personalEmail ?? null,
    parseAndValidateValue: (raw) => {
      const normalized = String(raw ?? "").trim().toLowerCase();
      if (!EMAIL_REGEX.test(normalized)) {
        throw ApiError.badRequest("Valid personal email address is required", null, "INVALID_EMAIL");
      }
      return { normalized, studentData: { personalEmail: normalized }, userData: {} };
    }
  },
  PROFILE_PHOTO: {
    label: "Profile photo",
    editableByStudent: true,
    requestRequired: false,
    requiresSupportingDocument: false,
    defaultStatus: {
      isVerified: false,
      isLocked: false,
      verificationSource: "NONE",
      allowChangeRequest: false
    },
    extractValue: (student) => student.profileImageUrl ?? null,
    parseAndValidateValue: (raw) => {
      const normalized = String(raw ?? "").trim();
      return { normalized, studentData: { profileImageUrl: normalized }, userData: {} };
    }
  }
});

/**
 * Resolves effective field status (explicit DB override merged over policy default).
 */
function resolveFieldStatus(fieldName, dbStatuses = []) {
  const policy = PROFILE_FIELD_POLICIES[fieldName];
  if (!policy) {
    throw ApiError.badRequest(`Unsupported profile field: ${fieldName}`, null, "INVALID_FIELD");
  }

  const saved = dbStatuses.find((entry) => entry.fieldName === fieldName);
  const status = saved
    ? {
        isVerified: saved.isVerified,
        isLocked: saved.isLocked,
        verificationSource: saved.verificationSource,
        allowChangeRequest: saved.allowChangeRequest,
        verifiedAt: saved.verifiedAt,
        verifiedById: saved.verifiedById
      }
    : {
        ...policy.defaultStatus,
        verifiedAt: null,
        verifiedById: null
      };

  let displayIndicator = null;
  if (status.isVerified) {
    if (status.verificationSource === "MOCK_PROVIDER") {
      displayIndicator = "Demo identity verified";
    } else if (status.verificationSource === "EXTERNAL_SYNC") {
      displayIndicator = "Verified via external sync";
    } else {
      displayIndicator = "Verified";
    }
  }

  return {
    fieldName,
    label: policy.label,
    ...status,
    editableByStudent: policy.policyControlled ? !status.isLocked : policy.editableByStudent && !status.isLocked,
    requestRequired: policy.requestRequired,
    canRequestChange: Boolean(policy.requestRequired && !status.isLocked && status.allowChangeRequest),
    requiresSupportingDocument: policy.requiresSupportingDocument,
    displayIndicator
  };
}

/**
 * Formats a Student record with distinct per-field verification & lock metadata.
 */
function formatStudentProfile(student) {
  const user = student.user;
  const dbStatuses = student.fieldStatuses || [];
  const fields = {};

  for (const fieldName of Object.keys(PROFILE_FIELD_POLICIES)) {
    const policy = PROFILE_FIELD_POLICIES[fieldName];
    const resolved = resolveFieldStatus(fieldName, dbStatuses);
    fields[fieldName] = {
      value: policy.extractValue(student, user),
      ...resolved
    };
  }

  const allowedChangeRequestFields = Object.keys(fields).filter(
    (fieldName) => fields[fieldName].canRequestChange
  );

  const identityFieldNames = ["FULL_NAME", "DATE_OF_BIRTH", "GENDER"];
  const allIdentityVerified = identityFieldNames.every(
    (fieldName) => fields[fieldName].isVerified && fields[fieldName].isLocked
  );
  const identitySource = allIdentityVerified
    ? fields.FULL_NAME.verificationSource
    : "NONE";
  const isMockIdentity = allIdentityVerified && identitySource === "MOCK_PROVIDER";

  return {
    id: student.id,
    userId: student.userId,
    usn: student.usn,
    name: student.name,
    dateOfBirth: formatDateOnly(student.dateOfBirth),
    gender: student.gender,
    branch: student.branch,
    department: student.department,
    batch: student.batch,
    cgpa: student.cgpa,
    admissionYear: student.admissionYear,
    currentSemester: student.currentSemester,
    primaryEmail: user?.email ?? null,
    personalEmail: student.personalEmail,
    phoneNumber: student.phoneNumber,
    profileImageUrl: student.profileImageUrl,
    identityVerified: student.identityVerified,
    identityVerification: {
      isVerified: allIdentityVerified,
      verificationSource: identitySource,
      isMock: isMockIdentity,
      displayBadge: isMockIdentity
        ? "Demo identity verified — mock provider"
        : allIdentityVerified
          ? `Identity verified (${identitySource})`
          : null,
      displayShortBadge: isMockIdentity
        ? "Demo identity verified"
        : allIdentityVerified
          ? "Identity verified"
          : null
    },
    allowedChangeRequestFields,
    collegeId: student.collegeId,
    college: student.college ?? null,
    fields,
    createdAt: student.createdAt,
    updatedAt: student.updatedAt
  };
}

const STUDENT_PROFILE_INCLUDE = {
  user: {
    select: {
      id: true,
      email: true,
      role: true,
      isActive: true,
      collegeId: true
    }
  },
  college: true,
  fieldStatuses: true
};

async function getStudentByIdOrThrow(studentId, prisma = defaultPrisma) {
  const student = await prisma.student.findUnique({
    where: { id: studentId },
    include: STUDENT_PROFILE_INCLUDE
  });

  if (!student) {
    throw ApiError.notFound("Student not found", "STUDENT_NOT_FOUND");
  }

  return student;
}

/**
 * Student: View own profile.
 */
async function getOwnProfile(studentId, prisma = defaultPrisma) {
  if (!studentId) {
    throw ApiError.notFound("Student profile not linked to this account", "STUDENT_PROFILE_MISSING");
  }
  const student = await getStudentByIdOrThrow(studentId, prisma);
  return formatStudentProfile(student);
}

/**
 * Student: Edit permitted profile fields (phoneNumber, personalEmail, profileImageUrl,
 * and primaryEmail only when unlocked by college policy).
 */
async function updateOwnProfile(studentId, rawBody, prisma = defaultPrisma) {
  if (!studentId) {
    throw ApiError.notFound("Student profile not linked to this account", "STUDENT_PROFILE_MISSING");
  }

  const forbiddenAttemptKeys = Object.keys(rawBody).filter((key) =>
    RESTRICTED_STUDENT_SELF_EDIT_KEYS.has(key)
  );
  if (forbiddenAttemptKeys.length > 0) {
    throw ApiError.forbidden(
      `Direct editing of restricted fields is not permitted (${forbiddenAttemptKeys.join(", ")}). Submit a profile change request or contact your placement cell.`,
      "RESTRICTED_FIELD_EDIT"
    );
  }

  const permittedKeys = ["phoneNumber", "personalEmail", "primaryEmail", "profileImageUrl"];
  const unknownKeys = Object.keys(rawBody).filter((key) => !permittedKeys.includes(key));
  if (unknownKeys.length > 0) {
    throw ApiError.badRequest(
      `Unsupported profile fields: ${unknownKeys.join(", ")}`,
      null,
      "UNSUPPORTED_FIELDS"
    );
  }

  const providedFields = permittedKeys.filter((key) => rawBody[key] !== undefined);
  if (providedFields.length === 0) {
    throw ApiError.badRequest("Provide at least one permitted profile field to update", null, "EMPTY_UPDATE");
  }

  const student = await getStudentByIdOrThrow(studentId, prisma);

  const fieldChecks = [
    { bodyKey: "phoneNumber", fieldEnum: "PHONE_NUMBER" },
    { bodyKey: "personalEmail", fieldEnum: "PERSONAL_EMAIL" },
    { bodyKey: "primaryEmail", fieldEnum: "PRIMARY_EMAIL" },
    { bodyKey: "profileImageUrl", fieldEnum: "PROFILE_PHOTO" }
  ];

  for (const { bodyKey, fieldEnum } of fieldChecks) {
    if (rawBody[bodyKey] !== undefined) {
      const status = resolveFieldStatus(fieldEnum, student.fieldStatuses);
      if (status.isLocked) {
        throw ApiError.forbidden(
          `${status.label} is locked by policy and cannot be edited directly`,
          fieldEnum === "PRIMARY_EMAIL" ? "POLICY_CONTROLLED_FIELD" : "FIELD_LOCKED"
        );
      }
    }
  }

  const nextPhone = rawBody.phoneNumber;
  const nextPersonalEmail = rawBody.personalEmail;
  const nextPrimaryEmail = rawBody.primaryEmail;
  const nextPhoto = rawBody.profileImageUrl;

  if (nextPersonalEmail && nextPersonalEmail === (nextPrimaryEmail || student.user.email)) {
    throw ApiError.badRequest(
      "Personal email must be different from primary email",
      null,
      "DUPLICATE_EMAIL_SAME_USER"
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    if (nextPersonalEmail && nextPersonalEmail !== student.personalEmail) {
      const existingUserWithEmail = await tx.user.findUnique({
        where: { email: nextPersonalEmail },
        select: { id: true }
      });
      if (existingUserWithEmail && existingUserWithEmail.id !== student.userId) {
        throw ApiError.conflict("Personal email is already in use", "EMAIL_IN_USE");
      }

      const existingStudentWithPersonal = await tx.student.findUnique({
        where: { personalEmail: nextPersonalEmail },
        select: { id: true }
      });
      if (existingStudentWithPersonal && existingStudentWithPersonal.id !== student.id) {
        throw ApiError.conflict("Personal email is already in use", "EMAIL_IN_USE");
      }
    }

    if (nextPrimaryEmail && nextPrimaryEmail !== student.user.email) {
      const existingUser = await tx.user.findUnique({
        where: { email: nextPrimaryEmail },
        select: { id: true }
      });
      if (existingUser && existingUser.id !== student.userId) {
        throw ApiError.conflict("Primary email is already in use", "EMAIL_IN_USE");
      }

      await tx.user.update({
        where: { id: student.userId },
        data: { email: nextPrimaryEmail }
      });

      await tx.profileFieldStatus.upsert({
        where: { studentId_fieldName: { studentId: student.id, fieldName: "PRIMARY_EMAIL" } },
        update: {
          isVerified: false,
          verificationSource: "NONE",
          verifiedAt: null,
          verifiedById: null
        },
        create: {
          studentId: student.id,
          fieldName: "PRIMARY_EMAIL",
          isVerified: false,
          isLocked: false,
          verificationSource: "NONE",
          allowChangeRequest: false
        }
      });
    }

    const studentUpdateData = {};
    if (nextPhone !== undefined) {
      studentUpdateData.phoneNumber = nextPhone;
    }
    if (nextPersonalEmail !== undefined) {
      studentUpdateData.personalEmail = nextPersonalEmail;
    }
    if (nextPhoto !== undefined) {
      studentUpdateData.profileImageUrl = nextPhoto;
    }

    if (Object.keys(studentUpdateData).length > 0) {
      await tx.student.update({
        where: { id: student.id },
        data: studentUpdateData
      });
    }

    if (nextPhone !== undefined && nextPhone !== student.phoneNumber) {
      await tx.profileFieldStatus.upsert({
        where: { studentId_fieldName: { studentId: student.id, fieldName: "PHONE_NUMBER" } },
        update: {
          isVerified: false,
          verificationSource: "NONE",
          verifiedAt: null,
          verifiedById: null
        },
        create: {
          studentId: student.id,
          fieldName: "PHONE_NUMBER",
          isVerified: false,
          isLocked: false,
          verificationSource: "NONE",
          allowChangeRequest: false
        }
      });

      await contactVerificationService.revokePendingChallengesForField(tx, {
        userId: student.userId,
        fieldName: "PHONE_NUMBER",
        reason: "TARGET_CONTACT_CHANGED"
      });
    }

    if (nextPersonalEmail !== undefined && nextPersonalEmail !== student.personalEmail) {
      await tx.profileFieldStatus.upsert({
        where: { studentId_fieldName: { studentId: student.id, fieldName: "PERSONAL_EMAIL" } },
        update: {
          isVerified: false,
          verificationSource: "NONE",
          verifiedAt: null,
          verifiedById: null
        },
        create: {
          studentId: student.id,
          fieldName: "PERSONAL_EMAIL",
          isVerified: false,
          isLocked: false,
          verificationSource: "NONE",
          allowChangeRequest: false
        }
      });

      await contactVerificationService.revokePendingChallengesForField(tx, {
        userId: student.userId,
        fieldName: "PERSONAL_EMAIL",
        reason: "TARGET_CONTACT_CHANGED"
      });
    }

    return tx.student.findUnique({
      where: { id: student.id },
      include: STUDENT_PROFILE_INCLUDE
    });
  });

  return formatStudentProfile(updated);
}

/**
 * Student: Upload profile photo file and attach URL to Student.profileImageUrl.
 */
async function updateOwnProfilePhoto(studentId, file, prisma = defaultPrisma) {
  if (!studentId) {
    throw ApiError.notFound("Student profile not linked to this account", "STUDENT_PROFILE_MISSING");
  }
  if (!file) {
    throw ApiError.badRequest("Profile photo file is required", null, "FILE_REQUIRED");
  }

  const student = await getStudentByIdOrThrow(studentId, prisma);
  const photoStatus = resolveFieldStatus("PROFILE_PHOTO", student.fieldStatuses);
  if (photoStatus.isLocked) {
    throw ApiError.forbidden("Profile photo is locked by policy", "FIELD_LOCKED");
  }

  const updated = await prisma.student.update({
    where: { id: student.id },
    data: { profileImageUrl: file.publicUrl },
    include: STUDENT_PROFILE_INCLUDE
  });

  return formatStudentProfile(updated);
}

/**
 * Student: Request OTP verification challenge for PHONE_NUMBER or PERSONAL_EMAIL.
 */
async function requestContactVerification(
  actorOrStudentId,
  fieldName,
  options = {},
  prisma = defaultPrisma
) {
  const isLegacyPrismaArg = options && typeof options.$transaction === "function";
  const actualOptions = isLegacyPrismaArg ? {} : options;
  const targetPrisma = isLegacyPrismaArg ? options : prisma;
  const service =
    targetPrisma === defaultPrisma
      ? contactVerificationService
      : contactVerificationService.createContactVerificationService({ prisma: targetPrisma });

  return service.issueContactOtp(actorOrStudentId, fieldName, actualOptions);
}

/**
 * Student: Resend OTP verification challenge for PHONE_NUMBER or PERSONAL_EMAIL.
 */
async function resendContactVerification(
  actorOrStudentId,
  fieldName,
  options = {},
  prisma = defaultPrisma
) {
  return requestContactVerification(actorOrStudentId, fieldName, options, prisma);
}

/**
 * Student: Confirm OTP for PHONE_NUMBER or PERSONAL_EMAIL atomically and mark field verified (while unlocked).
 */
async function confirmContactVerification(
  actorOrStudentId,
  { fieldName, otp },
  options = {},
  prisma = defaultPrisma
) {
  const isLegacyPrismaArg = options && typeof options.$transaction === "function";
  const actualOptions = isLegacyPrismaArg ? {} : options;
  const targetPrisma = isLegacyPrismaArg ? options : prisma;
  const service =
    targetPrisma === defaultPrisma
      ? contactVerificationService
      : contactVerificationService.createContactVerificationService({ prisma: targetPrisma });

  const verified = await service.confirmContactOtp(
    actorOrStudentId,
    { fieldName, otp },
    actualOptions
  );

  const refreshed = await getStudentByIdOrThrow(verified.studentId, targetPrisma);
  return formatStudentProfile(refreshed);
}

/**
 * Student: Retrieve sanitized contact verification & OTP cooldown status.
 */
async function getContactVerificationStatus(actorOrStudentId, query = {}, prisma = defaultPrisma) {
  const service =
    prisma === defaultPrisma
      ? contactVerificationService
      : contactVerificationService.createContactVerificationService({ prisma });
  return service.getContactVerificationStatus(actorOrStudentId, query);
}

/**
 * Student: View own education records, semester results, and uploaded documents.
 */
async function getOwnEducation(studentId, prisma = defaultPrisma) {
  if (!studentId) {
    throw ApiError.notFound("Student profile not linked to this account", "STUDENT_PROFILE_MISSING");
  }

  const records = await prisma.education.findMany({
    where: { studentId },
    include: {
      semesterResults: {
        orderBy: { semesterNumber: "asc" }
      },
      documents: {
        orderBy: { createdAt: "desc" }
      },
      verifiedBy: {
        select: {
          id: true,
          email: true,
          role: true
        }
      }
    },
    orderBy: { createdAt: "asc" }
  });

  return records;
}

/**
 * Student: Upload a permitted education document for one of their own education records.
 */
async function uploadEducationDocument(
  studentId,
  actorUserId,
  educationId,
  { type, semesterResultId },
  file,
  prisma = defaultPrisma
) {
  if (!studentId) {
    throw ApiError.notFound("Student profile not linked to this account", "STUDENT_PROFILE_MISSING");
  }
  if (!file) {
    throw ApiError.badRequest("Document file is required", null, "FILE_REQUIRED");
  }

  const education = await prisma.education.findUnique({
    where: { id: educationId },
    select: { id: true, studentId: true }
  });

  if (!education) {
    throw ApiError.notFound("Education record not found", "EDUCATION_NOT_FOUND");
  }

  if (education.studentId !== studentId) {
    throw ApiError.forbidden("You can only upload documents for your own education records", "FORBIDDEN");
  }

  if (semesterResultId) {
    const semResult = await prisma.semesterResult.findUnique({
      where: { id: semesterResultId },
      select: { id: true, educationId: true }
    });
    if (!semResult || semResult.educationId !== educationId) {
      throw ApiError.badRequest(
        "Semester result does not belong to the specified education record",
        null,
        "INVALID_SEMESTER_RESULT"
      );
    }
  }

  return prisma.educationDocument.create({
    data: {
      educationId,
      semesterResultId: semesterResultId ?? null,
      type,
      fileName: file.originalname,
      storageKey: file.storageKey,
      fileUrl: file.publicUrl,
      mimeType: file.mimetype,
      sizeBytes: file.size,
      verificationStatus: "PENDING",
      uploadedById: actorUserId
    }
  });
}

/**
 * FPC / Admin: List students scoped to FPC's college.
 */
async function listStudents(actor, query, prisma = defaultPrisma) {
  const { page = 1, limit = 20, branch, department, batch, search, collegeId } = query;

  const where = {};

  if (actor.role === "FPC") {
    where.collegeId = actor.collegeId;
  } else if (collegeId) {
    where.collegeId = collegeId;
  }

  if (branch) {
    where.branch = { equals: branch, mode: "insensitive" };
  }
  if (department) {
    where.department = { equals: department, mode: "insensitive" };
  }
  if (batch !== undefined) {
    where.batch = batch;
  }
  if (search) {
    where.OR = [
      { name: { contains: search, mode: "insensitive" } },
      { usn: { contains: search, mode: "insensitive" } },
      { user: { email: { contains: search, mode: "insensitive" } } }
    ];
  }

  const skip = (page - 1) * limit;

  const [students, total] = await Promise.all([
    prisma.student.findMany({
      where,
      include: STUDENT_PROFILE_INCLUDE,
      orderBy: [{ batch: "desc" }, { usn: "asc" }],
      skip,
      take: limit
    }),
    prisma.student.count({ where })
  ]);

  return {
    items: students.map(formatStudentProfile),
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1
    }
  };
}

/**
 * FPC / Admin: View full student profile, education, documents, and recent change requests.
 */
async function getStudentDetailsForReviewer(actor, studentId, prisma = defaultPrisma) {
  const student = await prisma.student.findUnique({
    where: { id: studentId },
    include: {
      ...STUDENT_PROFILE_INCLUDE,
      educationRecords: {
        include: {
          semesterResults: { orderBy: { semesterNumber: "asc" } },
          documents: { orderBy: { createdAt: "desc" } }
        },
        orderBy: { createdAt: "asc" }
      },
      profileChangeRequests: {
        orderBy: { createdAt: "desc" },
        take: 20
      }
    }
  });

  if (!student) {
    throw ApiError.notFound("Student not found", "STUDENT_NOT_FOUND");
  }

  assertCollegeAccess(actor, student.collegeId);

  return {
    ...formatStudentProfile(student),
    educationRecords: student.educationRecords,
    profileChangeRequests: student.profileChangeRequests
  };
}

/**
 * FPC / Admin: Create a student within authorized college scope.
 */
async function createStudent(actor, data, prisma = defaultPrisma) {
  const targetCollegeId = actor.role === "FPC" ? actor.collegeId : data.collegeId || actor.collegeId;
  if (!targetCollegeId) {
    throw ApiError.badRequest("collegeId is required", null, "COLLEGE_REQUIRED");
  }

  if (actor.role === "FPC" && data.collegeId && data.collegeId !== actor.collegeId) {
    throw ApiError.forbidden("FPC can only create students for their own college", "CROSS_COLLEGE_ACCESS_DENIED");
  }

  const college = await prisma.college.findUnique({ where: { id: targetCollegeId } });
  if (!college) {
    throw ApiError.notFound("College not found", "COLLEGE_NOT_FOUND");
  }

  const parsedDob = data.dateOfBirth ? parseStrictDateOfBirth(data.dateOfBirth).dbDate : null;
  const passwordHash = await hashPassword(data.password);

  const created = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        email: data.email,
        password: passwordHash,
        passwordHash,
        role: "STUDENT",
        isActive: true,
        collegeId: targetCollegeId
      }
    });

    const student = await tx.student.create({
      data: {
        userId: user.id,
        usn: data.usn,
        name: data.name,
        branch: data.branch,
        department: data.department || data.branch,
        batch: data.batch,
        cgpa: data.cgpa,
        collegeId: targetCollegeId,
        dateOfBirth: parsedDob,
        gender: data.gender ?? null,
        phoneNumber: data.phoneNumber ?? null,
        personalEmail: data.personalEmail ?? null,
        admissionYear: data.admissionYear ?? null,
        currentSemester: data.currentSemester ?? null
      }
    });

    await tx.profileFieldStatus.createMany({
      data: Object.entries(PROFILE_FIELD_POLICIES).map(([fieldName, policy]) => ({
        studentId: student.id,
        fieldName,
        isVerified: policy.defaultStatus.isVerified,
        isLocked: policy.defaultStatus.isLocked,
        verificationSource: policy.defaultStatus.verificationSource,
        allowChangeRequest: policy.defaultStatus.allowChangeRequest
      }))
    });

    return tx.student.findUnique({
      where: { id: student.id },
      include: STUDENT_PROFILE_INCLUDE
    });
  });

  return formatStudentProfile(created);
}

/**
 * FPC / Admin: Edit restricted student information inside a transaction with mandatory AuditLog.
 */
async function updateRestrictedStudentInfo(
  actor,
  studentId,
  payload,
  ipAddress = null,
  prisma = defaultPrisma
) {
  const { reason, ...changes } = payload;

  const updated = await prisma.$transaction(async (tx) => {
    if (typeof tx.$queryRaw === "function") {
      await tx.$queryRaw`
        SELECT "id"
        FROM "Student"
        WHERE "id" = ${studentId}
        FOR UPDATE
      `;
    }

    const student = await getStudentByIdOrThrow(studentId, tx);
    assertCollegeAccess(actor, student.collegeId);

    if (changes.collegeId !== undefined && changes.collegeId !== student.collegeId && actor.role !== "ADMIN") {
      throw ApiError.forbidden("Only ADMIN can transfer a student to a different college", "ADMIN_ONLY_FIELD");
    }

    const studentData = {};
    const userData = {};
    const auditEntries = [];
    const fieldsToMarkVerified = [];

    if (changes.name !== undefined && changes.name !== student.name) {
      auditEntries.push({ fieldName: "FULL_NAME", oldValue: student.name, newValue: changes.name });
      studentData.name = changes.name;
      fieldsToMarkVerified.push("FULL_NAME");
    }

    if (changes.dateOfBirth !== undefined) {
      const { normalized, dbDate } = parseStrictDateOfBirth(changes.dateOfBirth);
      const oldDob = formatDateOnly(student.dateOfBirth);
      if (normalized !== oldDob) {
        auditEntries.push({ fieldName: "DATE_OF_BIRTH", oldValue: oldDob, newValue: normalized });
        studentData.dateOfBirth = dbDate;
        fieldsToMarkVerified.push("DATE_OF_BIRTH");
      }
    }

    if (changes.gender !== undefined && changes.gender !== student.gender) {
      auditEntries.push({ fieldName: "GENDER", oldValue: student.gender, newValue: changes.gender });
      studentData.gender = changes.gender;
      fieldsToMarkVerified.push("GENDER");
    }

    if (changes.primaryEmail !== undefined && changes.primaryEmail !== student.user.email) {
      auditEntries.push({
        fieldName: "PRIMARY_EMAIL",
        oldValue: student.user.email,
        newValue: changes.primaryEmail
      });
      userData.email = changes.primaryEmail;
      fieldsToMarkVerified.push("PRIMARY_EMAIL");
    }

    if (changes.collegeId !== undefined && changes.collegeId !== student.collegeId) {
      auditEntries.push({ fieldName: "COLLEGE", oldValue: student.collegeId, newValue: changes.collegeId });
      studentData.collegeId = changes.collegeId;
      userData.collegeId = changes.collegeId;
      fieldsToMarkVerified.push("COLLEGE");
    }

    const directRestrictedKeys = ["usn", "branch", "department", "batch", "cgpa", "admissionYear", "currentSemester"];
    for (const key of directRestrictedKeys) {
      if (changes[key] !== undefined && changes[key] !== student[key]) {
        auditEntries.push({ fieldName: key, oldValue: student[key], newValue: changes[key] });
        studentData[key] = changes[key];
      }
    }

    if (auditEntries.length === 0) {
      throw ApiError.badRequest("No restricted fields were modified", null, "NO_CHANGES_DETECTED");
    }

    if (userData.email) {
      const existing = await tx.user.findUnique({ where: { email: userData.email }, select: { id: true } });
      if (existing && existing.id !== student.userId) {
        throw ApiError.conflict("Primary email is already in use", "EMAIL_IN_USE");
      }
    }

    if (studentData.collegeId) {
      const college = await tx.college.findUnique({ where: { id: studentData.collegeId } });
      if (!college) {
        throw ApiError.notFound("Target college not found", "COLLEGE_NOT_FOUND");
      }
    }

    if (Object.keys(userData).length > 0) {
      await tx.user.update({
        where: { id: student.userId },
        data: userData
      });
    }

    if (Object.keys(studentData).length > 0) {
      await tx.student.update({
        where: { id: student.id },
        data: studentData
      });
    }

    const now = new Date();
    for (const fieldName of fieldsToMarkVerified) {
      const currentStatus = resolveFieldStatus(fieldName, student.fieldStatuses);
      await tx.profileFieldStatus.upsert({
        where: { studentId_fieldName: { studentId: student.id, fieldName } },
        update: {
          isVerified: true,
          verificationSource: "FPC_VERIFIED",
          verifiedAt: now,
          verifiedById: actor.id
        },
        create: {
          studentId: student.id,
          fieldName,
          isVerified: true,
          isLocked: currentStatus.isLocked,
          verificationSource: "FPC_VERIFIED",
          allowChangeRequest: currentStatus.allowChangeRequest,
          verifiedAt: now,
          verifiedById: actor.id
        }
      });
    }

    for (const entry of auditEntries) {
      await recordAuditLog(tx, {
        actor,
        targetStudentId: student.id,
        entityType: "Student",
        entityId: student.id,
        action: "FPC_RESTRICTED_EDIT",
        fieldName: entry.fieldName,
        oldValue: entry.oldValue,
        newValue: entry.newValue,
        reason,
        ipAddress
      });
    }

    return tx.student.findUnique({
      where: { id: student.id },
      include: STUDENT_PROFILE_INCLUDE
    });
  });

  return formatStudentProfile(updated);
}

/**
 * FPC / Admin: Update per-field verification/lock/source policy with audit log.
 */
async function updateFieldPolicy(
  actor,
  studentId,
  payload,
  ipAddress = null,
  prisma = defaultPrisma
) {
  const { fieldName, isVerified, isLocked, verificationSource, allowChangeRequest, reason } = payload;

  const updated = await prisma.$transaction(async (tx) => {
    if (typeof tx.$queryRaw === "function") {
      await tx.$queryRaw`
        SELECT "id"
        FROM "Student"
        WHERE "id" = ${studentId}
        FOR UPDATE
      `;
    }

    const student = await getStudentByIdOrThrow(studentId, tx);
    assertCollegeAccess(actor, student.collegeId);

    const current = resolveFieldStatus(fieldName, student.fieldStatuses);

    const nextState = {
      isVerified: isVerified ?? current.isVerified,
      isLocked: isLocked ?? current.isLocked,
      verificationSource: verificationSource ?? current.verificationSource,
      allowChangeRequest: allowChangeRequest ?? current.allowChangeRequest
    };

    await tx.profileFieldStatus.upsert({
      where: { studentId_fieldName: { studentId: student.id, fieldName } },
      update: {
        ...nextState,
        verifiedAt: nextState.isVerified ? new Date() : null,
        verifiedById: nextState.isVerified ? actor.id : null
      },
      create: {
        studentId: student.id,
        fieldName,
        ...nextState,
        verifiedAt: nextState.isVerified ? new Date() : null,
        verifiedById: nextState.isVerified ? actor.id : null
      }
    });

    await recordAuditLog(tx, {
      actor,
      targetStudentId: student.id,
      entityType: "ProfileFieldStatus",
      entityId: `${student.id}:${fieldName}`,
      action: "FIELD_POLICY_UPDATED",
      fieldName,
      oldValue: JSON.stringify({
        isVerified: current.isVerified,
        isLocked: current.isLocked,
        verificationSource: current.verificationSource,
        allowChangeRequest: current.allowChangeRequest
      }),
      newValue: JSON.stringify(nextState),
      reason,
      ipAddress
    });

    return tx.student.findUnique({
      where: { id: student.id },
      include: STUDENT_PROFILE_INCLUDE
    });
  });

  return formatStudentProfile(updated);
}

/**
 * FPC / Admin: Verify or reject a student's education record inside a transaction with audit log.
 */
async function verifyStudentEducation(
  actor,
  studentId,
  educationId,
  { status, remarks, verifyDocuments },
  ipAddress = null,
  prisma = defaultPrisma
) {
  const student = await getStudentByIdOrThrow(studentId, prisma);
  assertCollegeAccess(actor, student.collegeId);

  const education = await prisma.education.findUnique({
    where: { id: educationId }
  });

  if (!education || education.studentId !== studentId) {
    throw ApiError.notFound("Education record not found for this student", "EDUCATION_NOT_FOUND");
  }

  const now = new Date();

  const updatedEducation = await prisma.$transaction(async (tx) => {
    const result = await tx.education.update({
      where: { id: educationId },
      data: {
        verificationStatus: status,
        verifiedById: actor.id,
        verifiedAt: now,
        verificationRemarks: remarks ?? null
      },
      include: {
        semesterResults: { orderBy: { semesterNumber: "asc" } },
        documents: { orderBy: { createdAt: "desc" } }
      }
    });

    if (verifyDocuments) {
      await tx.educationDocument.updateMany({
        where: {
          educationId,
          verificationStatus: "PENDING"
        },
        data: {
          verificationStatus: status,
          verifiedById: actor.id,
          verifiedAt: now,
          verificationRemarks: remarks ?? null
        }
      });
    }

    await recordAuditLog(tx, {
      actor,
      targetStudentId: studentId,
      entityType: "Education",
      entityId: educationId,
      action: status === "VERIFIED" ? "EDUCATION_VERIFIED" : "EDUCATION_REJECTED",
      fieldName: education.type,
      oldValue: education.verificationStatus,
      newValue: status,
      reason: remarks ?? null,
      ipAddress
    });

    return tx.education.findUnique({
      where: { id: educationId },
      include: {
        semesterResults: { orderBy: { semesterNumber: "asc" } },
        documents: { orderBy: { createdAt: "desc" } },
        verifiedBy: {
          select: { id: true, email: true, role: true }
        }
      }
    });
  });

  return updatedEducation;
}

/**
 * FPC / Admin: Verify or reject an individual education document with audit log.
 */
async function verifyStudentDocument(
  actor,
  studentId,
  documentId,
  { status, remarks },
  ipAddress = null,
  prisma = defaultPrisma
) {
  const student = await getStudentByIdOrThrow(studentId, prisma);
  assertCollegeAccess(actor, student.collegeId);

  const document = await prisma.educationDocument.findUnique({
    where: { id: documentId },
    include: { education: { select: { studentId: true } } }
  });

  if (!document || document.education.studentId !== studentId) {
    throw ApiError.notFound("Education document not found for this student", "DOCUMENT_NOT_FOUND");
  }

  const now = new Date();

  return prisma.$transaction(async (tx) => {
    const updatedDoc = await tx.educationDocument.update({
      where: { id: documentId },
      data: {
        verificationStatus: status,
        verifiedById: actor.id,
        verifiedAt: now,
        verificationRemarks: remarks ?? null
      }
    });

    await recordAuditLog(tx, {
      actor,
      targetStudentId: studentId,
      entityType: "EducationDocument",
      entityId: documentId,
      action: status === "VERIFIED" ? "DOCUMENT_VERIFIED" : "DOCUMENT_REJECTED",
      fieldName: document.type,
      oldValue: document.verificationStatus,
      newValue: status,
      reason: remarks ?? null,
      ipAddress
    });

    return updatedDoc;
  });
}

/**
 * FPC / Admin: View audit logs for a specific student in their college.
 */
async function getStudentAuditLogs(actor, studentId, prisma = defaultPrisma) {
  const student = await getStudentByIdOrThrow(studentId, prisma);
  assertCollegeAccess(actor, student.collegeId);

  return prisma.auditLog.findMany({
    where: { targetStudentId: studentId },
    include: {
      actor: {
        select: {
          id: true,
          email: true,
          role: true
        }
      }
    },
    orderBy: { createdAt: "desc" }
  });
}

module.exports = {
  PROFILE_FIELD_POLICIES,
  STUDENT_PROFILE_INCLUDE,
  resolveFieldStatus,
  formatStudentProfile,
  formatDateOnly,
  parseStrictDateOfBirth,
  recordAuditLog,
  getOwnProfile,
  updateOwnProfile,
  updateOwnProfilePhoto,
  requestContactVerification,
  resendContactVerification,
  confirmContactVerification,
  getContactVerificationStatus,
  getOwnEducation,
  uploadEducationDocument,
  listStudents,
  getStudentDetailsForReviewer,
  createStudent,
  updateRestrictedStudentInfo,
  updateFieldPolicy,
  verifyStudentEducation,
  verifyStudentDocument,
  getStudentAuditLogs
};
