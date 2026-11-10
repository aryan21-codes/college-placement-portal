/**
 * Operational application error with HTTP status code and machine-readable code.
 */
class ApiError extends Error {
  constructor(statusCode, message, options = {}) {
    super(message);
    this.name = "ApiError";
    this.statusCode = statusCode;
    this.code = options.code || "API_ERROR";
    this.details = options.details ?? null;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }

  static badRequest(message, details = null, code = "BAD_REQUEST") {
    return new ApiError(400, message, { code, details });
  }

  static unauthorized(message = "Authentication required", code = "UNAUTHORIZED") {
    return new ApiError(401, message, { code });
  }

  static forbidden(message = "You do not have permission to perform this action", code = "FORBIDDEN") {
    return new ApiError(403, message, { code });
  }

  static notFound(message = "Resource not found", code = "NOT_FOUND") {
    return new ApiError(404, message, { code });
  }

  static conflict(message, code = "CONFLICT", details = null) {
    return new ApiError(409, message, { code, details });
  }

  static gone(message = "Resource is no longer available", code = "GONE", details = null) {
    return new ApiError(410, message, { code, details });
  }

  static unprocessable(message, details = null, code = "VALIDATION_ERROR") {
    return new ApiError(422, message, { code, details });
  }

  static tooManyRequests(message = "Too many requests", details = null, code = "RATE_LIMIT_EXCEEDED") {
    return new ApiError(429, message, { code, details });
  }

  static serviceUnavailable(
    message = "Service temporarily unavailable",
    code = "SERVICE_UNAVAILABLE",
    details = null
  ) {
    return new ApiError(503, message, { code, details });
  }
}

module.exports = ApiError;
