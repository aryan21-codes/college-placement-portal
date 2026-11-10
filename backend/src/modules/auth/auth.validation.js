const { z } = require("zod");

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

module.exports = {
  loginSchema,
  changePasswordSchema
};
