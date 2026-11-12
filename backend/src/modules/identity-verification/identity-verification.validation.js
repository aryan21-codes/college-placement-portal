const { z } = require("zod");

const sessionIdParamSchema = {
  params: z.object({
    sessionId: z.string().uuid("Invalid identity verification session ID")
  })
};

// Reject any client-submitted status, identity fields, or verification flags.
const completeVerificationSchema = {
  params: sessionIdParamSchema.params,
  body: z.object({}).strict("Client request body must not override verification results or fields")
};

const cancelVerificationSchema = {
  params: sessionIdParamSchema.params,
  body: z
    .object({
      reason: z.string().trim().min(3, "Reason must be at least 3 characters").max(300).optional()
    })
    .strict()
};

module.exports = {
  sessionIdParamSchema,
  completeVerificationSchema,
  cancelVerificationSchema
};
