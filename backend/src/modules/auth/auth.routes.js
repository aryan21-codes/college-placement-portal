const express = require("express");
const authenticate = require("../../middleware/auth.middleware");
const validate = require("../../middleware/validate.middleware");
const {
  loginIpRateLimiter,
  registerIpRateLimiter,
  loginAccountRateLimiter,
  changePasswordRateLimiter
} = require("../../middleware/rate-limit.middleware");
const authController = require("./auth.controller");
const {
  loginSchema,
  changePasswordSchema,
  registerSchema,
  forgotPasswordSchema,
  resetPasswordSchema
} = require("./auth.validation");

const router = express.Router();

router.post(
  "/register",
  registerIpRateLimiter,
  validate(registerSchema),
  authController.register
);

router.post(
  "/login",
  loginIpRateLimiter,
  validate(loginSchema),
  loginAccountRateLimiter,
  authController.login
);
router.post(
  "/forgot-password",
  validate(forgotPasswordSchema),
  authController.forgotPassword
);
router.post(
  "/reset-password",
  validate(resetPasswordSchema),
  authController.resetPassword
);
router.get("/me", authenticate, authController.getMe);
router.post(
  "/change-password",
  authenticate,
  changePasswordRateLimiter,
  validate(changePasswordSchema),
  authController.changePassword
);

module.exports = router;
