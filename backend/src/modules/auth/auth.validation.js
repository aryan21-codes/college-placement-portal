const { z } = require("zod");
const { OTP_CODE_REGEX } = require("../../utils/otp");

const emailField = z
  .string({ required_error: "Email is required" })
  .trim()
  .email("Valid email address is required")
  .transform((val) => val.toLowerCase());

const newPasswordField = z
  .string({ required_error: "New password is required" })
  .min(8, "New password must be at least 8 characters")
  .max(128, "New password must not exceed 128 characters");

const loginSchema = {
  body: z.object({
    email: z
      .string({ required_error: "Email is required" })
      .trim()
      .email("Valid email address is required")
      .transform((val) => val.toLowerCase()),
    password: z
      .string({ required_error: "Password is required" })
      .min(1, "Password is required")
  })
};

const changePasswordSchema = {
  body: z.object({
    currentPassword: z
      .string({ required_error: "Current password is required" })
      .min(1, "Current password is required"),
    newPassword: z
      .string({ required_error: "New password is required" })
      .min(8, "New password must be at least 8 characters")
      .max(128, "New password must not exceed 128 characters")
  })
};

const phoneRegex = /^\+?[1-9]\d{7,14}$/;
const dateOnlyRegex = /^\d{4}-\d{2}-\d{2}$/;
const ALLOWED_GENDERS = ["MALE", "FEMALE", "OTHER"];

const registerSchema = {
  body: z.object({
    email: z
      .string({ required_error: "Email is required" })
      .trim()
      .email("Valid email address is required")
      .transform((val) => val.toLowerCase()),
    password: z
      .string({ required_error: "Password is required" })
      .min(8, "Password must be at least 8 characters")
      .max(128, "Password must not exceed 128 characters"),
    usn: z
      .string({ required_error: "USN is required" })
      .trim()
      .min(3, "USN must be at least 3 characters")
      .max(30, "USN must not exceed 30 characters")
      .transform((val) => val.toUpperCase()),
    name: z
      .string({ required_error: "Name is required" })
      .trim()
      .min(2, "Name must be at least 2 characters")
      .max(120, "Name must not exceed 120 characters"),
    branch: z
      .string({ required_error: "Branch is required" })
      .trim()
      .min(2, "Branch must be at least 2 characters")
      .max(50, "Branch must not exceed 50 characters"),
    department: z.string().trim().min(2).max(50).optional(),
    collegeId: z.string().uuid("Invalid collegeId format").optional(),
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
    phoneNumber: z
      .string()
      .trim()
      .regex(phoneRegex, "Phone number must be 8 to 15 digits (optional leading +)")
      .optional(),
    admissionYear: z.coerce.number().int().min(1990).max(2100).optional(),
    currentSemester: z.coerce.number().int().min(1).max(12).optional()
  })
};

const forgotPasswordSchema = {
  body: z.object({
    email: emailField
  })
};

const resetPasswordSchema = {
  body: z.object({
    email: emailField,
    otp: z
      .string({ required_error: "OTP is required" })
      .trim()
      .regex(OTP_CODE_REGEX, "OTP must be a 6-digit numeric code"),
    newPassword: newPasswordField
  })
};

module.exports = {
  loginSchema,
  changePasswordSchema,
  registerSchema,
  forgotPasswordSchema,
  resetPasswordSchema
};
