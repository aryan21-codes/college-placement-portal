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
  downloadDriveAttachment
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

module.exports = router;
