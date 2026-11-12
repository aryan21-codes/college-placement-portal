const { z } = require("zod");

const REQUESTABLE_FIELDS = [
  "FULL_NAME",
  "DATE_OF_BIRTH",
  "GENDER"
];

const CHANGE_REQUEST_STATUSES = ["PENDING", "APPROVED", "REJECTED"];

const requestIdParamSchema = {
  params: z.object({
    id: z.string().uuid("Invalid change request ID format")
  })
};

const createChangeRequestSchema = {
  body: z
    .object({
      fieldName: z.enum(REQUESTABLE_FIELDS, {
        errorMap: () => ({
          message: `fieldName must be one of: ${REQUESTABLE_FIELDS.join(", ")}`
        })
      }),
      requestedValue: z
        .string({ required_error: "Requested value is required" })
        .trim()
        .min(1, "Requested value cannot be empty")
        .max(200, "Requested value must not exceed 200 characters"),
      reason: z
        .string({ required_error: "Reason is required" })
        .trim()
        .min(5, "Reason must be at least 5 characters")
        .max(500, "Reason must not exceed 500 characters")
    })
    .strict()
};

const listChangeRequestsQuerySchema = {
  query: z.object({
    status: z.enum(CHANGE_REQUEST_STATUSES).optional(),
    fieldName: z.enum(REQUESTABLE_FIELDS).optional(),
    studentId: z.string().uuid("Invalid studentId format").optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20)
  })
};

const reviewChangeRequestSchema = {
  params: requestIdParamSchema.params,
  body: z
    .object({
      status: z.enum(["APPROVED", "REJECTED"], {
        errorMap: () => ({ message: "Review decision must be APPROVED or REJECTED" })
      }),
      reviewRemarks: z.string().trim().max(500).optional()
    })
    .strict()
    .superRefine((data, ctx) => {
      if (data.status === "REJECTED" && (!data.reviewRemarks || data.reviewRemarks.length < 3)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["reviewRemarks"],
          message: "Review remarks (at least 3 characters) are required when rejecting a request"
        });
      }
    })
};

module.exports = {
  REQUESTABLE_FIELDS,
  CHANGE_REQUEST_STATUSES,
  requestIdParamSchema,
  createChangeRequestSchema,
  listChangeRequestsQuerySchema,
  reviewChangeRequestSchema
};
