const express = require("express");
const authenticate = require("../../middleware/auth.middleware");
const { requireRoles } = require("../../middleware/role.middleware");
const validate = require("../../middleware/validate.middleware");
const applicationController = require("./application.controller");
const { createApplicationSchema } = require("./application.validation");

const router = express.Router();

router.use(authenticate);

// List drives: available to all authenticated users (students see application status)
router.get("/drives", applicationController.getDrives);

// Submit application: student only
router.post(
  "/",
  requireRoles("STUDENT"),
  validate(createApplicationSchema),
  applicationController.createApplication
);

// Get my applications: student only
router.get("/me", requireRoles("STUDENT"), applicationController.getMyApplications);

// Withdraw own application: student only
router.post("/:id/withdraw", requireRoles("STUDENT"), applicationController.withdrawApplication);

module.exports = router;
