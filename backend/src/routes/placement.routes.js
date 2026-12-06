const express = require("express");
const authenticate = require("../middleware/auth.middleware");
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

router.get("/stats", getPlacementStats);
router.get("/cycles", getPlacementCycles);
router.post("/cycles", createPlacementCycle);
router.get("/cycles/:identifier", getPlacementCycleById);
router.get("/cycles/:identifier/drives", getCycleDrives);
router.get("/cycles/:identifier/students", getCycleStudents);
router.get("/drives/:id", getPlacementDriveById);
router.get("/attachments/:attachmentId/download", downloadDriveAttachment);

module.exports = router;
