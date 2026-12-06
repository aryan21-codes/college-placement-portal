const ApiError = require("../utils/ApiError");

function formatZodIssues(issues) {
  return issues.map((issue) => ({
    field: issue.path.join(".") || "root",
    message: issue.message,
    code: issue.code
  }));
}

/**
 * Validates request body, query, and params against Zod schemas.
 * Stores parsed results on req.validated (avoiding mutation of Express 5 read-only getters).
 */
function validate(schemas = {}) {
  return async function validateRequest(req, _res, next) {
    try {
      req.validated = req.validated || {};

      if (schemas.params) {
        const parsedParams = await schemas.params.safeParseAsync(req.params);
        if (!parsedParams.success) {
          throw ApiError.badRequest(
            "Invalid route parameters",
            formatZodIssues(parsedParams.error.issues),
            "VALIDATION_ERROR"
          );
        }
        req.validated.params = parsedParams.data;
      }

      if (schemas.query) {
        const parsedQuery = await schemas.query.safeParseAsync(req.query);
        if (!parsedQuery.success) {
          throw ApiError.badRequest(
            "Invalid query parameters",
            formatZodIssues(parsedQuery.error.issues),
            "VALIDATION_ERROR"
          );
        }
        req.validated.query = parsedQuery.data;
      }

      if (schemas.body) {
        const parsedBody = await schemas.body.safeParseAsync(req.body ?? {});
        if (!parsedBody.success) {
          throw ApiError.badRequest(
            "Validation failed",
            formatZodIssues(parsedBody.error.issues),
            "VALIDATION_ERROR"
          );
        }
        req.validated.body = parsedBody.data;
        req.body = parsedBody.data;
      }

      next();
    } catch (error) {
      next(error);
    }
  };
}

module.exports = validate;
