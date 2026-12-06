const express = require("express");
const authenticate = require("../../middleware/auth.middleware");
const { requireRoles } = require("../../middleware/role.middleware");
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

const router = express.Router();

router.use(authenticate);

// Student gaps & student-specific routes must come before /:id parameter route
router.get("/student/:studentId/gaps", requireRoles("STUDENT", "FPC", "ADMIN"), getEducationGaps);
router.get("/student/:studentId", requireRoles("STUDENT", "FPC", "ADMIN"), getEducationsByStudent);

// Base education routes
router.post("/", requireRoles("STUDENT", "ADMIN"), createEducation);
router.get("/", requireRoles("STUDENT", "FPC", "ADMIN"), getEducations);
router.get("/:id", requireRoles("STUDENT", "FPC", "ADMIN"), getEducationById);
router.put("/:id", requireRoles("STUDENT", "ADMIN"), updateEducation);
router.delete("/:id", requireRoles("STUDENT", "ADMIN"), deleteEducation);

// Verification and lock management (FPC / ADMIN only)
router.patch("/:id/verify", requireRoles("FPC", "ADMIN"), verifyEducation);
router.patch("/:id/lock", requireRoles("FPC", "ADMIN"), lockEducation);

module.exports = router;
