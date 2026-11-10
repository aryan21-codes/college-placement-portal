const { z } = require("zod");
const { FIXED_OTP_LENGTH, OTP_CODE_REGEX } = require("../../utils/otp");

const ALLOWED_GENDERS = ["MALE", "FEMALE", "OTHER", "PREFER_NOT_TO_SAY"];

const PROFILE_FIELDS = [
  "FULL_NAME",
  "DATE_OF_BIRTH",
  "GENDER",
  "COLLEGE",
  "PHONE_NUMBER",
  "PRIMARY_EMAIL",
  "PERSONAL_EMAIL",
  "PROFILE_PHOTO"
];

const VERIFICATION_SOURCES = [
  "NONE",
  "COLLEGE_POLICY",
  "FPC_VERIFIED",
  "EMAIL_OTP",
  "PHONE_OTP",
  "DOCUMENT_VERIFIED",
  "EXTERNAL_SYNC",
  "MOCK_PROVIDER"
];

const DOCUMENT_TYPES = [
  "CLASS_10_MARKSHEET",
  "CLASS_12_MARKSHEET",
  "SEMESTER_MARKSHEET",
  "DEGREE_CERTIFICATE",
  "OTHER"
];

const VERIFICATION_DECISIONS = ["VERIFIED", "REJECTED"];

const RESTRICTED_STUDENT_SELF_EDIT_KEYS = new Set([
  "name",
  "dateOfBirth",
  "gender",
  "collegeId",
  "usn",
  "branch",
  "department",
  "batch",
  "cgpa",
  "admissionYear",
  "currentSemester",
  "identityVerified",
  "isVerified",
  "isLocked",
  "verificationSource",
  "allowChangeRequest",
  "fieldStatuses"
]);

const phoneRegex = /^\+?[1-9]\d{9,14}$/;
const dateOnlyRegex = /^\d{4}-\d{2}-\d{2}$/;

function isSafeProfileImageUrl(value) {
  if (value.startsWith("/uploads/profile-photos/")) {
    return true;
  }
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

const studentIdParamSchema = {
  params: z.object({
    id: z.string().uuid("Invalid student ID format")
  })
};

const uploadDocumentValidationSchema = {
  params: z.object({
    educationId: z.string().uuid("Invalid education ID format")
  }),
  body: z.object({
    type: z.enum(DOCUMENT_TYPES, {
      errorMap: () => ({ message: `Document type must be one of: ${DOCUMENT_TYPES.join(", ")}` })
    }),
    semesterResultId: z.string().uuid("Invalid semesterResultId format").optional()
  })
};

const verifyEducationValidationSchema = {
  params: z.object({
    id: z.string().uuid("Invalid student ID format"),
    educationId: z.string().uuid("Invalid education ID format")
  }),
  body: z
    .object({
      status: z.enum(VERIFICATION_DECISIONS),
      remarks: z.string().trim().max(500).optional(),
      verifyDocuments: z.boolean().optional().default(false)
    })
    .superRefine((data, ctx) => {
      if (data.status === "REJECTED" && (!data.remarks || data.remarks.length < 3)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["remarks"],
          message: "Remarks (at least 3 characters) are required when rejecting education verification"
        });
      }
    })
};

const verifyDocumentValidationSchema = {
  params: z.object({
    id: z.string().uuid("Invalid student ID format"),
    documentId: z.string().uuid("Invalid document ID format")
  }),
  body: z
    .object({
      status: z.enum(VERIFICATION_DECISIONS),
      remarks: z.string().trim().max(500).optional()
    })
    .superRefine((data, ctx) => {
      if (data.status === "REJECTED" && (!data.remarks || data.remarks.length < 3)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["remarks"],
          message: "Remarks (at least 3 characters) are required when rejecting a document"
        });
      }
    })
};

const listStudentsQuerySchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    branch: z.string().trim().min(1).optional(),
    department: z.string().trim().min(1).optional(),
    batch: z.coerce.number().int().min(2000).max(2100).optional(),
    search: z.string().trim().min(1).optional(),
    collegeId: z.string().uuid("Invalid collegeId format").optional()
  })
};

const updateOwnProfileSchema = {
  body: z
    .object({
      phoneNumber: z
        .string()
        .trim()
        .regex(phoneRegex, "Phone number must be 10 to 15 digits (optional leading +)")
        .optional(),
      personalEmail: z
        .string()
        .trim()
        .email("Valid personal email is required")
        .transform((val) => val.toLowerCase())
        .optional(),
      primaryEmail: z
        .string()
        .trim()
        .email("Valid primary email is required")
        .transform((val) => val.toLowerCase())
        .optional(),
      profileImageUrl: z
        .string()
        .trim()
        .refine(isSafeProfileImageUrl, "Profile photo must be a valid HTTP(S) URL or uploaded photo path")
        .optional()
    })
    .passthrough()
};

const createStudentSchema = {
  body: z.object({
    email: z
      .string()
      .trim()
      .email("Valid primary email is required")
      .transform((val) => val.toLowerCase()),
    password: z.string().min(8, "Password must be at least 8 characters").max(128),
    usn: z
      .string()
      .trim()
      .min(3)
      .max(30)
      .transform((val) => val.toUpperCase()),
    name: z.string().trim().min(2).max(120),
    branch: z.string().trim().min(2).max(50),
    department: z.string().trim().min(2).max(50).optional(),
    batch: z.coerce.number().int().min(2000).max(2100),
    cgpa: z.coerce.number().min(0).max(10),
    collegeId: z.string().uuid("Valid collegeId is required").optional(),
    dateOfBirth: z
      .string()
      .trim()
      .regex(dateOnlyRegex, "Date of birth must be in YYYY-MM-DD format")
      .optional(),
    gender: z
      .string()
      .trim()
      .transform((val) => val.toUpperCase())
      .refine((val) => ALLOWED_GENDERS.includes(val), `Gender must be one of: ${ALLOWED_GENDERS.join(", ")}`)
      .optional(),
    phoneNumber: z.string().trim().regex(phoneRegex).optional(),
    personalEmail: z
      .string()
      .trim()
      .email()
      .transform((val) => val.toLowerCase())
      .optional(),
    admissionYear: z.coerce.number().int().min(1990).max(2100).optional(),
    currentSemester: z.coerce.number().int().min(1).max(12).optional()
  })
};

const restrictedEditSchema = {
  params: studentIdParamSchema.params,
  body: z
    .object({
      name: z.string().trim().min(2).max(120).optional(),
      dateOfBirth: z
        .string()
        .trim()
        .regex(dateOnlyRegex, "Date of birth must be in YYYY-MM-DD format")
        .optional(),
      gender: z
        .string()
        .trim()
        .transform((val) => val.toUpperCase())
        .refine((val) => ALLOWED_GENDERS.includes(val), `Gender must be one of: ${ALLOWED_GENDERS.join(", ")}`)
        .optional(),
      primaryEmail: z
        .string()
        .trim()
        .email("Valid primary email is required")
        .transform((val) => val.toLowerCase())
        .optional(),
      collegeId: z.string().uuid("Invalid collegeId format").optional(),
      usn: z
        .string()
        .trim()
        .min(3)
        .max(30)
        .transform((val) => val.toUpperCase())
        .optional(),
      branch: z.string().trim().min(2).max(50).optional(),
      department: z.string().trim().min(2).max(50).optional(),
      batch: z.coerce.number().int().min(2000).max(2100).optional(),
      cgpa: z.coerce.number().min(0).max(10).optional(),
      admissionYear: z.coerce.number().int().min(1990).max(2100).optional(),
      currentSemester: z.coerce.number().int().min(1).max(12).optional(),
      reason: z
        .string({ required_error: "Audit reason is required for restricted edits" })
        .trim()
        .min(5, "Audit reason must be at least 5 characters")
        .max(500)
    })
    .superRefine((data, ctx) => {
      const editableKeys = Object.keys(data).filter((key) => key !== "reason" && data[key] !== undefined);
      if (editableKeys.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["root"],
          message: "Provide at least one restricted field to update"
        });
      }
    })
};

const updateFieldPolicySchema = {
  params: studentIdParamSchema.params,
  body: z
    .object({
      fieldName: z.enum(PROFILE_FIELDS),
      isVerified: z.boolean().optional(),
      isLocked: z.boolean().optional(),
      verificationSource: z.enum(VERIFICATION_SOURCES).optional(),
      allowChangeRequest: z.boolean().optional(),
      reason: z
        .string({ required_error: "Audit reason is required when updating field policy" })
        .trim()
        .min(3, "Reason must be at least 3 characters")
        .max(500)
    })
    .superRefine((data, ctx) => {
      const hasPolicyChange =
        data.isVerified !== undefined ||
        data.isLocked !== undefined ||
        data.verificationSource !== undefined ||
        data.allowChangeRequest !== undefined;
      if (!hasPolicyChange) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["root"],
          message: "Provide at least one field policy flag to update"
        });
      }
    })
};

const requestContactVerificationSchema = {
  body: z
    .object({
      fieldName: z.enum(["PHONE_NUMBER", "PERSONAL_EMAIL"])
    })
    .strict()
};

const resendContactVerificationSchema = {
  body: z
    .object({
      fieldName: z.enum(["PHONE_NUMBER", "PERSONAL_EMAIL"])
    })
    .strict()
};

const confirmContactVerificationSchema = {
  body: z
    .object({
      fieldName: z.enum(["PHONE_NUMBER", "PERSONAL_EMAIL"]),
      otp: z
        .string({
          required_error: "OTP is required",
          invalid_type_error: `OTP must be a ${FIXED_OTP_LENGTH}-digit string`
        })
        .trim()
        .regex(OTP_CODE_REGEX, `OTP must be a ${FIXED_OTP_LENGTH}-digit code`)
    })
    .strict()
};

const getContactVerificationStatusSchema = {
  query: z
    .object({
      fieldName: z.enum(["PHONE_NUMBER", "PERSONAL_EMAIL"]).optional()
    })
    .strict()
};

module.exports = {
  ALLOWED_GENDERS,
  PROFILE_FIELDS,
  VERIFICATION_SOURCES,
  DOCUMENT_TYPES,
  VERIFICATION_DECISIONS,
  RESTRICTED_STUDENT_SELF_EDIT_KEYS,
  studentIdParamSchema,
  uploadDocumentValidationSchema,
  verifyEducationValidationSchema,
  verifyDocumentValidationSchema,
  listStudentsQuerySchema,
  updateOwnProfileSchema,
  createStudentSchema,
  restrictedEditSchema,
  updateFieldPolicySchema,
  requestContactVerificationSchema,
  resendContactVerificationSchema,
  confirmContactVerificationSchema,
  getContactVerificationStatusSchema
};
