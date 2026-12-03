const express = require("express");
const router = express.Router();

const { uploadPdfSingle } = require("../middleware/upload.middleware");
const {
  extractJobFromPdf,
  createJobPost
} = require("../controllers/job.controller");

// TODO: Add Student Details team authentication and ADMIN role guard during integration.
router.post(
  "/extract-pdf",
  uploadPdfSingle("file", { required: true }),
  extractJobFromPdf
);

// TODO: Add Student Details team authentication and ADMIN role guard during integration.
router.post(
  "/",
  uploadPdfSingle("file", { required: false }),
  createJobPost
);

module.exports = router;
