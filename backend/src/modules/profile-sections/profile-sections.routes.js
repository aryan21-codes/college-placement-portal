const express = require("express");
const authenticate = require("../../middleware/auth.middleware");
const { requireRoles } = require("../../middleware/role.middleware");
const validate = require("../../middleware/validate.middleware");
const { SECTION_SCHEMAS } = require("./profile-sections.validation");
const { createSectionController } = require("./profile-sections.controller");

/**
 * Creates a self-service CRUD router for a Student Profile section
 * (Technical Skills, Languages, or Subjects).
 */
function createSectionRouter(sectionKey) {
  const schemas = SECTION_SCHEMAS[sectionKey];
  if (!schemas) {
    throw new Error(`Missing validation schemas for section: ${sectionKey}`);
  }

  const controller = createSectionController(sectionKey);
  const router = express.Router();

  router.use(authenticate, requireRoles("STUDENT"));

  router.get("/", controller.list);
  router.post("/", validate(schemas.createSchema), controller.create);
  router.put("/:id", validate(schemas.updateSchema), controller.update);
  router.patch("/:id", validate(schemas.updateSchema), controller.update);
  router.delete("/:id", validate(schemas.deleteSchema), controller.remove);

  return router;
}

module.exports = {
  createSectionRouter
};
