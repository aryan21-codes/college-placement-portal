const jwt = require("jsonwebtoken");
const env = require("../config/env");
const ApiError = require("./ApiError");

const JWT_ISSUER = "college-placement-portal";

/**
 * Signs a short-lived access token for an authenticated user.
 */
function signAccessToken(user) {
  const payload = {
    sub: user.id,
    role: user.role,
    collegeId: user.collegeId ?? null,
    studentId: user.studentId ?? null
  };

  return jwt.sign(payload, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn,
    issuer: JWT_ISSUER
  });
}

/**
 * Verifies an access token and normalizes JWT errors into ApiError(401).
 */
function verifyAccessToken(token) {
  try {
    return jwt.verify(token, env.jwtSecret, {
      issuer: JWT_ISSUER
    });
  } catch (error) {
    if (error.name === "TokenExpiredError") {
      throw ApiError.unauthorized("Access token has expired", "TOKEN_EXPIRED");
    }
    throw ApiError.unauthorized("Invalid access token", "INVALID_TOKEN");
  }
}

module.exports = {
  signAccessToken,
  verifyAccessToken
};
