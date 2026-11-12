const express = require("express");
const env = require("../../config/env");
const authenticate = require("../../middleware/auth.middleware");
const { requireRoles } = require("../../middleware/role.middleware");
const validate = require("../../middleware/validate.middleware");
const { createIdentityVerificationController } = require("./identity-verification.controller");
const defaultService = require("./identity-verification.service");
const {
  completeVerificationSchema,
  cancelVerificationSchema
} = require("./identity-verification.validation");

/**
 * Builds the identity-verification Express router.
 * Mock verification completion is permitted only in development and test environments.
 */
function createIdentityVerificationRouter({
  service = defaultService,
  nodeEnv,
  isProduction,
  isMockProvider = env.identityVerificationProvider === "MOCK_PROVIDER"
} = {}) {
  const effectiveNodeEnv =
    nodeEnv !== undefined
      ? nodeEnv
      : isProduction === true
        ? "production"
        : process.env.NODE_ENV !== undefined
          ? process.env.NODE_ENV
          : env.nodeEnv;
  const effectiveIsProduction =
    isProduction ?? env.normalizeNodeEnv(effectiveNodeEnv) === "production";
  const allowMockCompletionRoute =
    !effectiveIsProduction && env.isMockEnvironmentAllowed(effectiveNodeEnv);

  const router = express.Router();
  const controller = createIdentityVerificationController(service);

  router.use(authenticate);

  router.get(
    "/status",
    requireRoles("STUDENT"),
    controller.getVerificationStatus
  );

  router.post(
    "/start",
    requireRoles("STUDENT"),
    controller.startVerification
  );

  // Never expose mock-completion endpoint outside development/test environments
  if (!isMockProvider || allowMockCompletionRoute) {
    router.post(
      "/:sessionId/complete",
      requireRoles("STUDENT"),
      validate(completeVerificationSchema),
      controller.completeVerification
    );
  }

  router.post(
    "/:sessionId/cancel",
    requireRoles("STUDENT", "ADMIN"),
    validate(cancelVerificationSchema),
    controller.cancelVerification
  );

  return router;
}

module.exports = createIdentityVerificationRouter();
module.exports.createIdentityVerificationRouter = createIdentityVerificationRouter;
