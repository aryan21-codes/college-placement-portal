const express = require("express");
const authenticate = require("../../middleware/auth.middleware");
const { requireRoles } = require("../../middleware/role.middleware");
const validate = require("../../middleware/validate.middleware");
const { uploadSupportingDocument } = require("../../middleware/upload.middleware");
const requestController = require("./request.controller");
const {
  requestIdParamSchema,
  createChangeRequestSchema,
  listChangeRequestsQuerySchema,
  reviewChangeRequestSchema
} = require("./request.validation");

const router = express.Router();

router.use(authenticate);

// Student routes (must come before /:id)
router.post(
  "/",
  requireRoles("STUDENT"),
  uploadSupportingDocument,
  validate(createChangeRequestSchema),
  requestController.createChangeRequest
);

router.get(
  "/me",
  requireRoles("STUDENT"),
  validate(listChangeRequestsQuerySchema),
  requestController.listOwnChangeRequests
);

// FPC / Admin routes
router.get(
  "/",
  requireRoles("FPC", "ADMIN"),
  validate(listChangeRequestsQuerySchema),
  requestController.listChangeRequests
);

router.get(
  "/:id",
  requireRoles("STUDENT", "FPC", "ADMIN"),
  validate(requestIdParamSchema),
  requestController.getChangeRequestById
);

router.patch(
  "/:id/review",
  requireRoles("FPC", "ADMIN"),
  validate(reviewChangeRequestSchema),
  requestController.reviewChangeRequest
);

module.exports = router;
