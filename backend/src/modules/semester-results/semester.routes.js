const express = require("express");
const router = express.Router();

const {
  createSemesterResult,
  bulkUpsertSemesterResults,
  getSemesterResultsByEducation,
  getSemesterResultById,
  updateSemesterResult,
  deleteSemesterResult
} = require("./semester.controller");

router.post("/", createSemesterResult);
router.post("/bulk", bulkUpsertSemesterResults);
router.get("/education/:educationId", getSemesterResultsByEducation);
router.get("/:id", getSemesterResultById);
router.put("/:id", updateSemesterResult);
router.delete("/:id", deleteSemesterResult);

module.exports = router;

