const express = require("express");
const authenticate = require("../../middleware/auth.middleware");
const { requireRoles } = require("../../middleware/role.middleware");
const experienceController = require("./work-experience.controller");

const router = express.Router();

// Require authenticated user with STUDENT role for self-service experience profile management
router.use(authenticate);
router.use(requireRoles("STUDENT"));

// Standard CRUD endpoints
router.get("/", experienceController.getExperiences);
router.get("/:id", experienceController.getExperienceById);
router.post("/", experienceController.createExperience);
router.put("/:id", experienceController.updateExperience);
router.patch("/:id", experienceController.updateExperience);
router.delete("/:id", experienceController.deleteExperience);

module.exports = router;
