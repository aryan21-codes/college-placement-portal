const express = require("express");
const authenticate = require("../middleware/auth.middleware");
const { requireRoles } = require("../middleware/role.middleware");
const {
  getPlacementStats,
  getPlacementCycles,
  createPlacementCycle,
  getPlacementCycleById,
  getCycleDrives,
  getCycleStudents,
  getPlacementDriveById,
  downloadDriveAttachment,
  updateDriveStatus,
  updateDriveSettings,
  bulkUpdateDriveApplications,
  sendDriveReminder,
  recordDriveAbsence,
  listCycleAbsences,
  exportCycleAbsencesCsv,
  getStudentPlacementDetail,
  updateDriveProfile,
  updateDriveQuestions,
  updateDriveStages,
  updateDriveTalentLens
} = require("../controllers/placement.controller");

const router = express.Router();

router.use(authenticate);

// Student-accessible placement overview & drive information
router.get("/stats", getPlacementStats);
router.get("/cycles", getPlacementCycles);
router.get("/cycles/:identifier", getPlacementCycleById);
router.get("/cycles/:identifier/drives", getCycleDrives);
router.get("/drives/:id", getPlacementDriveById);
router.get("/attachments/:attachmentId/download", downloadDriveAttachment);

// Coordinator-only (FPC / ADMIN) placement management & student report endpoints
router.post("/cycles", requireRoles("FPC", "ADMIN"), createPlacementCycle);
router.get("/cycles/:identifier/students", requireRoles("FPC", "ADMIN"), getCycleStudents);
router.get("/cycles/:identifier/absences", requireRoles("FPC", "ADMIN"), listCycleAbsences);
router.get("/cycles/:identifier/absences/export", requireRoles("FPC", "ADMIN"), exportCycleAbsencesCsv);
router.patch("/drives/:id/status", requireRoles("FPC", "ADMIN"), updateDriveStatus);
router.patch("/drives/:id/settings", requireRoles("FPC", "ADMIN"), updateDriveSettings);
router.patch("/drives/:id/profile", requireRoles("FPC", "ADMIN"), updateDriveProfile);
router.patch("/drives/:id/questions", requireRoles("FPC", "ADMIN"), updateDriveQuestions);
router.patch("/drives/:id/stages", requireRoles("FPC", "ADMIN"), updateDriveStages);
router.patch("/drives/:id/talentlens", requireRoles("FPC", "ADMIN"), updateDriveTalentLens);
router.patch("/drives/:id/applications/bulk", requireRoles("FPC", "ADMIN"), bulkUpdateDriveApplications);
router.post("/drives/:id/reminders", requireRoles("FPC", "ADMIN"), sendDriveReminder);
router.post("/drives/:id/absences", requireRoles("FPC", "ADMIN"), recordDriveAbsence);
router.get("/students/:studentId", requireRoles("FPC", "ADMIN"), getStudentPlacementDetail);

module.exports = router;
