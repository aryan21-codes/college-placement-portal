const express = require("express");
const authenticate = require("../../middleware/auth.middleware");
const { requireRoles } = require("../../middleware/role.middleware");
const {
  createSemesterResult,
  bulkUpsertSemesterResults,
  getSemesterResultsByEducation,
  getSemesterResultById,
  updateSemesterResult,
  deleteSemesterResult
} = require("./semester.controller");

const router = express.Router();

router.use(authenticate);

// Bulk and education-specific routes must come before /:id
router.post("/bulk", requireRoles("STUDENT", "ADMIN"), bulkUpsertSemesterResults);
router.get("/education/:educationId", requireRoles("STUDENT", "FPC", "ADMIN"), getSemesterResultsByEducation);

// Base semester result CRUD
router.post("/", requireRoles("STUDENT", "ADMIN"), createSemesterResult);
router.get("/:id", requireRoles("STUDENT", "FPC", "ADMIN"), getSemesterResultById);
router.put("/:id", requireRoles("STUDENT", "ADMIN"), updateSemesterResult);
router.delete("/:id", requireRoles("STUDENT", "ADMIN"), deleteSemesterResult);

module.exports = router;
