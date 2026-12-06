const express = require("express");
const { z } = require("zod");
const authenticate = require("../../middleware/auth.middleware");
const { requireRoles } = require("../../middleware/role.middleware");
const validate = require("../../middleware/validate.middleware");
const experienceController = require("./work-experience.controller");

const router = express.Router();

const experienceIdParamSchema = {
  params: z.object({
    id: z.string().uuid("Experience id must be a valid UUID")
  })
};

// Require authenticated user with STUDENT role for self-service experience profile management
router.use(authenticate);
router.use(requireRoles("STUDENT"));

// Standard CRUD endpoints
router.get("/", experienceController.getExperiences);
router.get("/:id", validate(experienceIdParamSchema), experienceController.getExperienceById);
router.post("/", experienceController.createExperience);
router.put("/:id", validate(experienceIdParamSchema), experienceController.updateExperience);
router.patch("/:id", validate(experienceIdParamSchema), experienceController.updateExperience);
router.delete("/:id", validate(experienceIdParamSchema), experienceController.deleteExperience);

module.exports = router;
