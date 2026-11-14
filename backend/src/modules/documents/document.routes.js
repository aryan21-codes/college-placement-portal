const express = require("express");
const authenticate = require("../../middleware/auth.middleware");
const { requireRoles } = require("../../middleware/role.middleware");
const { uploadEducationDocument } = require("../../middleware/upload.middleware");
const {
  createDocument,
  getDocuments,
  getDocumentById,
  getDocumentsByEducation,
  getDocumentsBySemesterResult,
  getDocumentsByStudent,
  updateDocument,
  deleteDocument
} = require("./document.controller");

const router = express.Router();

router.use(authenticate);

// Specific nested filters must come before /:id
router.get("/education/:educationId", requireRoles("STUDENT", "FPC", "ADMIN"), getDocumentsByEducation);
router.get("/semester/:semesterResultId", requireRoles("STUDENT", "FPC", "ADMIN"), getDocumentsBySemesterResult);
router.get("/student/:studentId", requireRoles("STUDENT", "FPC", "ADMIN"), getDocumentsByStudent);

// Base document routes
router.post(
  "/",
  requireRoles("STUDENT", "ADMIN"),
  uploadEducationDocument,
  createDocument
);
router.get("/", requireRoles("STUDENT", "FPC", "ADMIN"), getDocuments);
router.get("/:id", requireRoles("STUDENT", "FPC", "ADMIN"), getDocumentById);
router.put("/:id", requireRoles("STUDENT", "ADMIN"), updateDocument);
router.delete("/:id", requireRoles("STUDENT", "ADMIN"), deleteDocument);

module.exports = router;
