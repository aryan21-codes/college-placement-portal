const ApiError = require("../utils/ApiError");

/**
 * Restricts route access to users matching one of the allowed roles.
 * Enforces college assignment when the authenticated actor is an FPC.
 */
function requireRoles(...allowedRoles) {
  return function roleGuard(req, _res, next) {
    if (!req.user) {
      return next(ApiError.unauthorized("Authentication required", "UNAUTHORIZED"));
    }

    if (!allowedRoles.includes(req.user.role)) {
      return next(
        ApiError.forbidden(
          `Access denied for role ${req.user.role}. Required: ${allowedRoles.join(", ")}`,
          "INSUFFICIENT_ROLE"
        )
      );
    }

    if (req.user.role === "FPC" && !req.user.collegeId) {
      return next(
        ApiError.forbidden(
          "FPC account must be assigned to a college",
          "COLLEGE_SCOPE_REQUIRED"
        )
      );
    }

    return next();
  };
}

/**
 * Ensures an FPC actor can only access records belonging to their own college.
 */
function assertCollegeAccess(actor, targetCollegeId) {
  if (actor.role === "ADMIN") {
    return;
  }

  if (actor.role === "FPC") {
    if (!actor.collegeId || !targetCollegeId || actor.collegeId !== targetCollegeId) {
      throw ApiError.forbidden(
        "You can only access students and requests belonging to your college",
        "CROSS_COLLEGE_ACCESS_DENIED"
      );
    }
    return;
  }

  throw ApiError.forbidden("Insufficient permissions", "FORBIDDEN");
}

module.exports = {
  requireRoles,
  assertCollegeAccess
};
