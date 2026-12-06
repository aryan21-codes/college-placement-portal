const express = require("express");
const router = express.Router();

const authenticate = require("../middleware/auth.middleware");
const { requireRoles } = require("../middleware/role.middleware");
const { uploadPdfSingle } = require("../middleware/upload.middleware");
const {
  extractJobFromPdf,
  createJobPost
} = require("../controllers/job.controller");

router.use(authenticate, requireRoles("FPC", "ADMIN"));

router.post(
  "/extract-pdf",
  uploadPdfSingle("file", { required: true }),
  extractJobFromPdf
);

router.post(
  "/",
  uploadPdfSingle("file", { required: false }),
  createJobPost
);

module.exports = router;
