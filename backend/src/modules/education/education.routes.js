const express = require("express");
const router = express.Router();

const {
  createEducation,
  getEducations,
  getEducationById,
  getEducationsByStudent,
  updateEducation,
  deleteEducation,
  getEducationGaps,
  verifyEducation,
  lockEducation
} = require("./education.controller");

router.post("/", createEducation);
router.get("/", getEducations);
router.get("/student/:studentId", getEducationsByStudent);
router.get("/student/:studentId/gaps", getEducationGaps);
router.get("/:id", getEducationById);
router.put("/:id", updateEducation);
router.delete("/:id", deleteEducation);
router.patch("/:id/verify", verifyEducation);
router.patch("/:id/lock", lockEducation);

module.exports = router;

