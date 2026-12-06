const multer = require("multer");
const { ZodError } = require("zod");
const env = require("../config/env");
const ApiError = require("../utils/ApiError");
const { removeUploadedFileSafe } = require("./upload.middleware");

function handlePrismaError(err) {
  if (!err || typeof err.code !== "string" || !err.code.startsWith("P")) {
    return null;
  }

  if (err.code === "P2002") {
    const targets = Array.isArray(err.meta?.target) ? err.meta.target.join(", ") : "unique field";
    return ApiError.conflict(`Duplicate value violates unique constraint (${targets})`, "UNIQUE_CONSTRAINT_VIOLATION");
  }

  if (err.code === "P2025") {
    return ApiError.notFound("Requested record was not found", "RECORD_NOT_FOUND");
  }

  if (err.code === "P2003") {
    return ApiError.badRequest("Invalid foreign key reference", null, "FOREIGN_KEY_VIOLATION");
  }

  return null;
}

/**
 * Global Express error handling middleware.
 */
function errorMiddleware(err, req, res, _next) {
  if (req?.file) {
    removeUploadedFileSafe(req.file).catch(() => {});
  }

  let normalizedError = err;

  if (err instanceof SyntaxError && err.type === "entity.parse.failed") {
    normalizedError = ApiError.badRequest("Malformed JSON request body", null, "INVALID_JSON");
  } else if (err instanceof multer.MulterError) {
    const message =
      err.code === "LIMIT_FILE_SIZE"
        ? `File exceeds maximum allowed size of ${Math.round(env.maxFileSizeBytes / (1024 * 1024))}MB`
        : err.message;
    normalizedError = ApiError.badRequest(message, null, err.code || "UPLOAD_ERROR");
  } else if (err instanceof ZodError) {
    normalizedError = ApiError.badRequest(
      "Validation failed",
      err.issues.map((issue) => ({
        field: issue.path.join(".") || "root",
        message: issue.message,
        code: issue.code
      })),
      "VALIDATION_ERROR"
    );
  } else if (!(err instanceof ApiError)) {
    const prismaApiError = handlePrismaError(err);
    if (prismaApiError) {
      normalizedError = prismaApiError;
    }
  }

  const statusCode = normalizedError instanceof ApiError ? normalizedError.statusCode : 500;
  const isServerError = statusCode >= 500;

  if (isServerError && !env.isTest) {
    console.error("[UnhandledError]", err);
  }

  const errorMessage =
    isServerError && env.isProduction
      ? "An unexpected internal error occurred"
      : normalizedError.message || "Internal server error";

  let errorsArray = [];
  if (normalizedError instanceof ApiError && normalizedError.details) {
    errorsArray = Array.isArray(normalizedError.details)
      ? normalizedError.details
      : [normalizedError.details];
  }

  const responseBody = {
    success: false,
    message: errorMessage,
    errors: errorsArray,
    error: {
      code: normalizedError instanceof ApiError ? normalizedError.code : "INTERNAL_SERVER_ERROR",
      message: errorMessage
    }
  };

  if (normalizedError instanceof ApiError && normalizedError.details) {
    responseBody.error.details = normalizedError.details;
  }

  if (
    statusCode === 429 &&
    Number.isFinite(normalizedError?.details?.retryAfterSeconds) &&
    normalizedError.details.retryAfterSeconds >= 1
  ) {
    res.setHeader("Retry-After", String(Math.ceil(normalizedError.details.retryAfterSeconds)));
  }

  if (!env.isProduction && !env.isTest && isServerError && err?.stack) {
    responseBody.error.stack = err.stack;
  }

  res.status(statusCode).json(responseBody);
}

module.exports = errorMiddleware;
