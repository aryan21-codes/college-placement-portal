const crypto = require("crypto");

const FIXED_OTP_LENGTH = 6;
const OTP_CODE_REGEX = /^\d{6}$/;

/**
 * Generates a cryptographically secure 6-digit numeric OTP string preserving leading zeroes.
 */
function generateNumericOtp(length = FIXED_OTP_LENGTH) {
  if (!Number.isInteger(length) || length !== FIXED_OTP_LENGTH) {
    throw new Error(
      `Invalid OTP length: ${length}. Only ${FIXED_OTP_LENGTH}-digit OTPs are supported`
    );
  }
  const upperBound = 10 ** FIXED_OTP_LENGTH;
  const randomValue = crypto.randomInt(0, upperBound);
  return String(randomValue).padStart(FIXED_OTP_LENGTH, "0");
}

function normalizeOtpTarget(purposeOrField, rawTarget) {
  if (rawTarget === undefined || rawTarget === null) {
    return "";
  }
  const str = String(rawTarget).trim();
  const key = String(purposeOrField || "").trim().toUpperCase();
  if (key.includes("EMAIL")) {
    return str.toLowerCase();
  }
  return str;
}

/**
 * Computes a domain-separated keyed HMAC-SHA256 digest binding OTP to user, purpose, and target.
 */
function hashOtp({ otp, userId, purpose, target, secret }) {
  if (!secret || String(secret).trim().length < 16) {
    throw new Error("A strong server-side OTP_HASH_SECRET is required for OTP hashing");
  }
  if (!otp || !userId || !purpose || !target) {
    throw new Error("otp, userId, purpose, and target are required to compute OTP hash");
  }

  const normalizedTarget = normalizeOtpTarget(purpose, target);
  const payload = `otp-v1:${userId}:${purpose}:${normalizedTarget}:${String(otp).trim()}`;
  return crypto.createHmac("sha256", String(secret)).update(payload).digest("hex");
}

/**
 * Performs constant-time verification against a stored HMAC-SHA256 hex digest.
 */
function verifyOtpHash({ otp, storedHash, userId, purpose, target, secret }) {
  if (typeof otp !== "string" || typeof storedHash !== "string" || storedHash.length === 0) {
    return false;
  }
  if (!/^[a-f0-9]+$/i.test(storedHash)) {
    return false;
  }

  let computedHex;
  try {
    computedHex = hashOtp({ otp, userId, purpose, target, secret });
  } catch {
    return false;
  }

  const expectedBuf = Buffer.from(computedHex, "hex");
  const actualBuf = Buffer.from(storedHash, "hex");
  if (expectedBuf.length !== actualBuf.length || expectedBuf.length === 0) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

/**
 * Computes an irreversible keyed digest for rate-limit identifiers so PII is not stored in buckets.
 */
function hashRateLimitKey(rawKey, secret) {
  if (!secret || String(secret).trim().length < 16) {
    throw new Error("A strong server-side secret is required for rate-limit key hashing");
  }
  return crypto.createHmac("sha256", String(secret)).update(`rl-v1:${String(rawKey)}`).digest("hex");
}

/**
 * Masks phone number or email address for safe API responses and audit metadata.
 */
function maskContactTarget(purposeOrField, target) {
  const normalized = normalizeOtpTarget(purposeOrField, target);
  if (!normalized) {
    return null;
  }

  const key = String(purposeOrField || "").trim().toUpperCase();
  if (key.includes("EMAIL")) {
    const atIndex = normalized.indexOf("@");
    if (atIndex <= 0) {
      return "***";
    }
    const local = normalized.slice(0, atIndex);
    const domain = normalized.slice(atIndex + 1);
    const visiblePrefix = local.slice(0, Math.min(2, local.length));
    return `${visiblePrefix}***@${domain}`;
  }

  const visibleDigits = Math.min(4, normalized.length);
  const maskedLen = Math.max(0, normalized.length - visibleDigits);
  return `${"*".repeat(maskedLen)}${normalized.slice(-visibleDigits)}`;
}

module.exports = {
  FIXED_OTP_LENGTH,
  OTP_CODE_REGEX,
  generateNumericOtp,
  normalizeOtpTarget,
  hashOtp,
  verifyOtpHash,
  hashRateLimitKey,
  maskContactTarget
};
