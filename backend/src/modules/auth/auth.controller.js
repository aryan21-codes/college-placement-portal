const ApiResponse = require("../../utils/ApiResponse");
const asyncHandler = require("../../utils/asyncHandler");
const authService = require("./auth.service");

const login = asyncHandler(async (req, res) => {
  const result = await authService.login(req.validated.body);
  return ApiResponse.ok(res, "Login successful", result);
});

const getMe = asyncHandler(async (req, res) => {
  const user = await authService.getCurrentUser(req.user.id);
  return ApiResponse.ok(res, "Authenticated user fetched", user);
});

const changePassword = asyncHandler(async (req, res) => {
  const result = await authService.changePassword(req.user.id, req.validated.body);
  return ApiResponse.ok(res, "Password changed successfully", result);
});

const register = asyncHandler(async (req, res) => {
  const result = await authService.registerStudent(req.validated.body);
  return ApiResponse.created(res, "Student registration successful", result);
});

const forgotPassword = asyncHandler(async (req, res) => {
  const result = await authService.requestPasswordReset({
    email: req.validated.body.email,
    ip: req.ip
  });
  return ApiResponse.ok(res, result.message, { requested: result.requested });
});

const resetPassword = asyncHandler(async (req, res) => {
  const result = await authService.resetPassword(req.validated.body);
  return ApiResponse.ok(res, "Password reset successful", result);
});

module.exports = {
  login,
  getMe,
  changePassword,
  register,
  forgotPassword,
  resetPassword
};
