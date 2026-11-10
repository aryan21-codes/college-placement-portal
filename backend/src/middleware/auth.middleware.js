const prisma = require("../config/prisma");
const ApiError = require("../utils/ApiError");
const asyncHandler = require("../utils/asyncHandler");
const { verifyAccessToken } = require("../utils/jwt");

/**
 * Authenticates requests using a Bearer JWT and attaches fresh user context to req.user.
 */
const authenticate = asyncHandler(async (req, _res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw ApiError.unauthorized("Missing or invalid Authorization header", "MISSING_TOKEN");
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    throw ApiError.unauthorized("Missing access token", "MISSING_TOKEN");
  }

  const decoded = verifyAccessToken(token);

  const user = await prisma.user.findUnique({
    where: { id: decoded.sub },
    select: {
      id: true,
      email: true,
      role: true,
      isActive: true,
      collegeId: true,
      student: {
        select: {
          id: true,
          collegeId: true
        }
      }
    }
  });

  if (!user) {
    throw ApiError.unauthorized("Account no longer exists", "ACCOUNT_NOT_FOUND");
  }

  if (!user.isActive) {
    throw ApiError.forbidden("Account is deactivated", "ACCOUNT_INACTIVE");
  }

  req.user = {
    id: user.id,
    email: user.email,
    role: user.role,
    collegeId: user.collegeId ?? user.student?.collegeId ?? null,
    studentId: user.student?.id ?? null
  };

  next();
});

module.exports = authenticate;
