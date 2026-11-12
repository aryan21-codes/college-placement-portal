const express = require("express");
const router = express.Router();

const {
  createDocument,
  getDocuments,
  getDocumentById,
  getDocumentsByEducation,
  getDocumentsBySemesterResult,
  updateDocument,
  deleteDocument
} = require("./document.controller");

router.post("/", createDocument);
router.get("/", getDocuments);
router.get("/education/:educationId", getDocumentsByEducation);
router.get("/semester/:semesterResultId", getDocumentsBySemesterResult);
router.get("/:id", getDocumentById);
router.put("/:id", updateDocument);
router.delete("/:id", deleteDocument);

module.exports = router;

