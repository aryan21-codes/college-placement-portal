const { z } = require("zod");
const { PROFILE_SECTIONS, getSectionConfig } = require("./profile-sections.config");

const itemIdParamSchema = {
  params: z.object({
    id: z.string().uuid("Invalid record ID format")
  })
};

function createRequiredTextField(label, maxLength) {
  return z
    .string({
      required_error: `${label} is required`,
      invalid_type_error: `${label} must be a string`
    })
    .trim()
    .min(1, `${label} cannot be empty`)
    .max(maxLength, `${label} must not exceed ${maxLength} characters`)
    .transform((val) => val.replace(/\s+/g, " "));
}

/**
 * Generates strict Zod validation schemas for create, update, and delete
 * operations of a profile section.
 */
function createSectionSchemas(sectionKey) {
  const cfg = getSectionConfig(sectionKey);

  const createShape = {
    [cfg.nameField]: createRequiredTextField(cfg.nameLabel, cfg.nameMaxLength)
  };
  const updateShape = {
    [cfg.nameField]: createRequiredTextField(cfg.nameLabel, cfg.nameMaxLength).optional()
  };

  if (cfg.hasProficiency) {
    createShape.proficiency = createRequiredTextField("Proficiency", cfg.proficiencyMaxLength);
    updateShape.proficiency = createRequiredTextField("Proficiency", cfg.proficiencyMaxLength).optional();
  }

  return {
    createSchema: {
      body: z.object(createShape).strict()
    },
    updateSchema: {
      params: itemIdParamSchema.params,
      body: z
        .object(updateShape)
        .strict()
        .superRefine((data, ctx) => {
          const hasAnyField = Object.values(data).some((val) => val !== undefined);
          if (!hasAnyField) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["root"],
              message: `Provide at least one ${cfg.entityLabel.toLowerCase()} field to update`
            });
          }
        })
    },
    deleteSchema: {
      params: itemIdParamSchema.params
    }
  };
}

const SECTION_SCHEMAS = Object.freeze(
  Object.fromEntries(
    Object.keys(PROFILE_SECTIONS).map((key) => [key, createSectionSchemas(key)])
  )
);

module.exports = {
  itemIdParamSchema,
  createSectionSchemas,
  SECTION_SCHEMAS
};
