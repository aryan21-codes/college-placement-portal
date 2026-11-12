const ApiResponse = require("../../utils/ApiResponse");
const asyncHandler = require("../../utils/asyncHandler");
const defaultService = require("./identity-verification.service");

function createIdentityVerificationController(service = defaultService) {
  return {
    startVerification: asyncHandler(async (req, res) => {
      const result = await service.startVerification(req.user, req.ip);
      return ApiResponse.created(res, "Identity verification session started", result);
    }),

    completeVerification: asyncHandler(async (req, res) => {
      const result = await service.completeVerification(
        req.user,
        req.validated.params.sessionId,
        req.ip
      );
      return ApiResponse.ok(res, "Identity verification completed", result);
    }),

    cancelVerification: asyncHandler(async (req, res) => {
      const result = await service.cancelVerification(
        req.user,
        req.validated.params.sessionId,
        req.validated.body,
        req.ip
      );
      return ApiResponse.ok(res, "Identity verification session cancelled", result);
    }),

    getVerificationStatus: asyncHandler(async (req, res) => {
      const result = await service.getVerificationStatus(req.user);
      return ApiResponse.ok(res, "Identity verification status fetched", result);
    })
  };
}

module.exports = {
  createIdentityVerificationController,
  ...createIdentityVerificationController()
};
