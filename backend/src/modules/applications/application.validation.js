const { z } = require("zod");

const createApplicationSchema = {
  body: z.object({
    driveId: z
      .string({ required_error: "driveId is required" })
      .uuid("Invalid drive ID format")
  })
};

module.exports = {
  createApplicationSchema
};
