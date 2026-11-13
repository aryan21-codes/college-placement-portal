const express = require("express");
const router = express.Router();
const authenticate = require("../../middleware/auth.middleware");

// Optional auth middleware: attach req.user if Authorization header is present
function optionalAuth(req, res, next) {
  if (req.user) return next();
  const authHeader = req.headers?.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    return authenticate(req, res, next);
  }
  next();
}

router.use(optionalAuth);

const {
  createDocument,
  getDocuments,
  getDocumentById,
  getDocumentsByStudent,
  getDocumentsByEducation,
  getDocumentsBySemesterResult,
  updateDocument,
  deleteDocument
} = require("./document.controller");

router.post("/", createDocument);
router.get("/", getDocuments);
router.get("/education/:educationId", getDocumentsByEducation);
router.get("/semester/:semesterResultId", getDocumentsBySemesterResult);
// Must be registered BEFORE /:id so Express does not treat 'student' as an :id parameter
router.get("/student/:studentId", getDocumentsByStudent);
router.get("/:id", getDocumentById);
router.put("/:id", updateDocument);
router.delete("/:id", deleteDocument);

module.exports = router;
