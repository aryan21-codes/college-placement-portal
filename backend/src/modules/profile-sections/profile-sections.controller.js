const ApiResponse = require("../../utils/ApiResponse");
const asyncHandler = require("../../utils/asyncHandler");
const { getSectionConfig } = require("./profile-sections.config");
const profileSectionsService = require("./profile-sections.service");

/**
 * Builds HTTP controller handlers for a student profile section.
 */
function createSectionController(sectionKey) {
  const cfg = getSectionConfig(sectionKey);

  return {
    list: asyncHandler(async (req, res) => {
      const items = await profileSectionsService.listItems(sectionKey, req.user.studentId);
      return ApiResponse.ok(res, `${cfg.pluralLabel} fetched successfully`, items);
    }),

    create: asyncHandler(async (req, res) => {
      const item = await profileSectionsService.createItem(
        sectionKey,
        req.user.studentId,
        req.validated.body
      );
      return ApiResponse.created(res, `${cfg.entityLabel} added successfully`, item);
    }),

    update: asyncHandler(async (req, res) => {
      const item = await profileSectionsService.updateItem(
        sectionKey,
        req.user.studentId,
        req.validated.params.id,
        req.validated.body
      );
      return ApiResponse.ok(res, `${cfg.entityLabel} updated successfully`, item);
    }),

    remove: asyncHandler(async (req, res) => {
      const result = await profileSectionsService.deleteItem(
        sectionKey,
        req.user.studentId,
        req.validated.params.id
      );
      return ApiResponse.ok(res, `${cfg.entityLabel} deleted successfully`, result);
    })
  };
}

module.exports = {
  createSectionController
};
