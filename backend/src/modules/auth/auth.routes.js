const express = require("express");
const authenticate = require("../../middleware/auth.middleware");
const validate = require("../../middleware/validate.middleware");
const {
  loginIpRateLimiter,
  loginAccountRateLimiter,
  changePasswordRateLimiter
} = require("../../middleware/rate-limit.middleware");
const authController = require("./auth.controller");
const { loginSchema, changePasswordSchema, registerSchema } = require("./auth.validation");

const router = express.Router();

router.post(
  "/register",
  loginIpRateLimiter,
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
router.get("/me", authenticate, authController.getMe);
router.post(
  "/change-password",
  authenticate,
  changePasswordRateLimiter,
  validate(changePasswordSchema),
  authController.changePassword
);

module.exports = router;
