const net = require("net");
const path = require("path");
const dotenv = require("dotenv");
const { FIXED_OTP_LENGTH } = require("../utils/otp");

dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const SUPPORTED_IDENTITY_PROVIDERS = Object.freeze(["MOCK_PROVIDER", "DISABLED"]);
const SUPPORTED_EMAIL_PROVIDERS = Object.freeze([
  "DISABLED",
  "MOCK_EMAIL_PROVIDER",
  "HTTP_EMAIL_PROVIDER"
]);
const SUPPORTED_SMS_PROVIDERS = Object.freeze([
  "DISABLED",
  "MOCK_SMS_PROVIDER",
  "HTTP_SMS_PROVIDER"
]);
const MOCK_ALLOWED_NODE_ENVS = Object.freeze(["development", "test"]);
const TRUST_PROXY_PRESETS = Object.freeze(["loopback", "linklocal", "uniquelocal"]);
const MAX_TRUST_PROXY_HOPS = 5;
const MAX_OTP_CLEANUP_BATCH_SIZE = 5000;
const DEFAULT_OTP_CLEANUP_BATCH_SIZE = 500;
const MAX_OTP_CHALLENGE_RETENTION_HOURS = 8760;
const DEFAULT_OTP_CHALLENGE_RETENTION_HOURS = 168;
const MIN_HTTP_TIMEOUT_MS = 100;
const MAX_HTTP_TIMEOUT_MS = 30000;

function normalizeNodeEnv(targetNodeEnv) {
  return String(targetNodeEnv ?? "").trim().toLowerCase();
}

function isMockEnvironmentAllowed(targetNodeEnv) {
  return MOCK_ALLOWED_NODE_ENVS.includes(normalizeNodeEnv(targetNodeEnv));
}

const rawNodeEnv = process.env.NODE_ENV;
const normalizedNodeEnv = normalizeNodeEnv(rawNodeEnv);
const nodeEnv = normalizedNodeEnv || null;
const isTest = nodeEnv === "test";

function requireEnv(name, fallbackForTest) {
  const value = process.env[name];
  if (value && value.trim().length > 0) {
    return value.trim();
  }
  if (isTest && fallbackForTest) {
    return fallbackForTest;
  }
  throw new Error(`Missing required environment variable: ${name}`);
}

/**
 * Validates OTP HMAC hashing secret. Never falls back to weak or JWT secrets.
 */
function validateOtpHashSecret(targetNodeEnv, rawOtpSecret, currentJwtSecret) {
  const isTargetTest = normalizeNodeEnv(targetNodeEnv) === "test";
  const secret =
    rawOtpSecret && String(rawOtpSecret).trim().length > 0
      ? String(rawOtpSecret).trim()
      : isTargetTest
        ? "test-only-otp-hash-secret-key-do-not-use-in-prod"
        : "";

  if (!secret) {
    throw new Error(
      "Missing required environment variable: OTP_HASH_SECRET (must be a strong random secret distinct from JWT_SECRET)"
    );
  }

  if (!isTargetTest && secret.length < 32) {
    throw new Error(
      "SECURITY_ERROR: OTP_HASH_SECRET must be at least 32 characters in non-test environments"
    );
  }

  if (currentJwtSecret && secret === String(currentJwtSecret).trim()) {
    throw new Error(
      "SECURITY_ERROR: OTP_HASH_SECRET must be separate from and not equal to JWT_SECRET"
    );
  }

  return secret;
}

/**
 * Validates identity-verification provider configuration and enforces
 * that MOCK_PROVIDER can run only in development or test environments.
 */
function validateIdentityVerificationConfig(targetNodeEnv, rawProvider) {
  const normalizedEnv = normalizeNodeEnv(targetNodeEnv);
  const mockAllowed = isMockEnvironmentAllowed(normalizedEnv);
  const fallback = mockAllowed ? "MOCK_PROVIDER" : "DISABLED";
  const provider = (
    rawProvider && rawProvider.trim().length > 0 ? rawProvider.trim() : fallback
  ).toUpperCase();

  if (!SUPPORTED_IDENTITY_PROVIDERS.includes(provider)) {
    throw new Error(
      `Invalid IDENTITY_VERIFICATION_PROVIDER "${provider}". Allowed: ${SUPPORTED_IDENTITY_PROVIDERS.join(", ")}`
    );
  }

  if (provider === "MOCK_PROVIDER" && !mockAllowed) {
    throw new Error(
      `SECURITY_ERROR: MOCK_PROVIDER is permitted only in development or test environments (received NODE_ENV="${normalizedEnv || "unset"}"). Configure an authorized identity verification provider or DISABLED.`
    );
  }

  return provider;
}

function validateHttpUrl(rawUrl, varName, targetNodeEnv = null) {
  if (!rawUrl || String(rawUrl).trim().length === 0) {
    throw new Error(`Missing required environment variable: ${varName}`);
  }
  let parsed;
  try {
    parsed = new URL(String(rawUrl).trim());
  } catch {
    throw new Error(`Invalid URL for ${varName}`);
  }
  const allowInsecureHttp = isMockEnvironmentAllowed(targetNodeEnv);
  if (parsed.protocol !== "https:" && !(allowInsecureHttp && parsed.protocol === "http:")) {
    throw new Error(
      `Invalid URL protocol for ${varName}; ${allowInsecureHttp ? "expected http or https" : "https is required outside development and test"}`
    );
  }
  return parsed.toString();
}

/**
 * Validates email delivery provider config. Fails closed to DISABLED when unset
 * and refuses MOCK_EMAIL_PROVIDER outside explicit development/test environments.
 */
function validateEmailProviderConfig(targetNodeEnv, rawProvider, envSource = process.env) {
  const normalizedEnv = normalizeNodeEnv(targetNodeEnv);
  const mockAllowed = isMockEnvironmentAllowed(normalizedEnv);
  const provider = (
    rawProvider && String(rawProvider).trim().length > 0 ? String(rawProvider).trim() : "DISABLED"
  ).toUpperCase();

  if (!SUPPORTED_EMAIL_PROVIDERS.includes(provider)) {
    throw new Error(
      `Invalid EMAIL_PROVIDER "${provider}". Allowed: ${SUPPORTED_EMAIL_PROVIDERS.join(", ")}`
    );
  }

  if (provider === "MOCK_EMAIL_PROVIDER" && !mockAllowed) {
    throw new Error(
      `SECURITY_ERROR: MOCK_EMAIL_PROVIDER is permitted only when NODE_ENV is explicitly development or test (received NODE_ENV="${normalizedEnv || "unset"}").`
    );
  }

  if (provider === "HTTP_EMAIL_PROVIDER") {
    validateHttpUrl(envSource.EMAIL_API_URL, "EMAIL_API_URL", normalizedEnv);
    if (!envSource.EMAIL_API_KEY || String(envSource.EMAIL_API_KEY).trim().length === 0) {
      throw new Error("Missing required environment variable: EMAIL_API_KEY");
    }
    if (!envSource.EMAIL_FROM || String(envSource.EMAIL_FROM).trim().length === 0) {
      throw new Error("Missing required environment variable: EMAIL_FROM");
    }
    parsePositiveInt(envSource.EMAIL_TIMEOUT_MS, 5000, "EMAIL_TIMEOUT_MS", {
      min: MIN_HTTP_TIMEOUT_MS,
      max: MAX_HTTP_TIMEOUT_MS
    });
  }

  return provider;
}

/**
 * Validates SMS delivery provider config. Fails closed to DISABLED when unset
 * and refuses MOCK_SMS_PROVIDER outside explicit development/test environments.
 */
function validateSmsProviderConfig(targetNodeEnv, rawProvider, envSource = process.env) {
  const normalizedEnv = normalizeNodeEnv(targetNodeEnv);
  const mockAllowed = isMockEnvironmentAllowed(normalizedEnv);
  const provider = (
    rawProvider && String(rawProvider).trim().length > 0 ? String(rawProvider).trim() : "DISABLED"
  ).toUpperCase();

  if (!SUPPORTED_SMS_PROVIDERS.includes(provider)) {
    throw new Error(
      `Invalid SMS_PROVIDER "${provider}". Allowed: ${SUPPORTED_SMS_PROVIDERS.join(", ")}`
    );
  }

  if (provider === "MOCK_SMS_PROVIDER" && !mockAllowed) {
    throw new Error(
      `SECURITY_ERROR: MOCK_SMS_PROVIDER is permitted only when NODE_ENV is explicitly development or test (received NODE_ENV="${normalizedEnv || "unset"}").`
    );
  }

  if (provider === "HTTP_SMS_PROVIDER") {
    validateHttpUrl(envSource.SMS_API_URL, "SMS_API_URL", normalizedEnv);
    if (!envSource.SMS_API_KEY || String(envSource.SMS_API_KEY).trim().length === 0) {
      throw new Error("Missing required environment variable: SMS_API_KEY");
    }
    if (!envSource.SMS_SENDER_ID || String(envSource.SMS_SENDER_ID).trim().length === 0) {
      throw new Error("Missing required environment variable: SMS_SENDER_ID");
    }
    parsePositiveInt(envSource.SMS_TIMEOUT_MS, 5000, "SMS_TIMEOUT_MS", {
      min: MIN_HTTP_TIMEOUT_MS,
      max: MAX_HTTP_TIMEOUT_MS
    });
  }

  return provider;
}

function parsePositiveInt(rawValue, fallback, name, { min = 1, max = Number.MAX_SAFE_INTEGER } = {}) {
  if (rawValue === undefined || rawValue === null || String(rawValue).trim() === "") {
    return fallback;
  }
  const parsed = Number(rawValue);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`Invalid integer for ${name}: ${rawValue}`);
  }
  return parsed;
}

/**
 * Enforces the fixed 6-digit OTP policy across configuration and validation.
 */
function validateOtpLength(rawValue) {
  if (rawValue === undefined || rawValue === null || String(rawValue).trim() === "") {
    return FIXED_OTP_LENGTH;
  }
  const parsed = Number(String(rawValue).trim());
  if (!Number.isInteger(parsed) || parsed !== FIXED_OTP_LENGTH) {
    throw new Error(
      `Invalid OTP_LENGTH "${rawValue}": only ${FIXED_OTP_LENGTH}-digit OTPs are supported to match confirmation validation`
    );
  }
  return parsed;
}

function isValidTrustedProxyToken(token) {
  const normalized = token.toLowerCase();
  if (TRUST_PROXY_PRESETS.includes(normalized)) {
    return true;
  }
  if (net.isIP(token) !== 0) {
    return true;
  }
  const slashIndex = token.indexOf("/");
  if (slashIndex > 0) {
    const addr = token.slice(0, slashIndex);
    const prefixRaw = token.slice(slashIndex + 1);
    if (!/^\d+$/.test(prefixRaw)) {
      return false;
    }
    const prefix = Number(prefixRaw);
    const ipVersion = net.isIP(addr);
    if (ipVersion === 4) {
      return prefix >= 1 && prefix <= 32;
    }
    if (ipVersion === 6) {
      return prefix >= 1 && prefix <= 128;
    }
  }
  return false;
}

/**
 * Validates Express trust proxy setting safely. Defaults to false (safe local direct IP)
 * and rejects blanket "true" / wildcard configurations that allow X-Forwarded-For spoofing.
 */
function validateTrustProxyConfig(rawValue) {
  if (rawValue === undefined || rawValue === null || String(rawValue).trim() === "") {
    return false;
  }
  const trimmed = String(rawValue).trim();
  const lower = trimmed.toLowerCase();

  if (lower === "false" || lower === "0" || lower === "off") {
    return false;
  }

  if (["true", "yes", "on", "*", "0.0.0.0/0", "::/0"].includes(lower)) {
    throw new Error(
      `SECURITY_ERROR: Blindly setting TRUST_PROXY="${trimmed}" allows X-Forwarded-For IP spoofing. Set an explicit trusted hop count (1-${MAX_TRUST_PROXY_HOPS}, e.g. 1 behind Render) or explicit trusted proxy IPs/CIDRs.`
    );
  }

  if (/^-?\d+$/.test(trimmed)) {
    const hops = Number(trimmed);
    if (!Number.isInteger(hops) || hops < 1 || hops > MAX_TRUST_PROXY_HOPS) {
      throw new Error(
        `Invalid TRUST_PROXY hop count "${trimmed}": expected an integer between 1 and ${MAX_TRUST_PROXY_HOPS}, or "false"`
      );
    }
    return hops;
  }

  const entries = trimmed.split(",").map((part) => part.trim());
  if (entries.some((entry) => entry.length === 0 || !isValidTrustedProxyToken(entry))) {
    throw new Error(
      `Invalid TRUST_PROXY value "${trimmed}": expected "false", hop count (1-${MAX_TRUST_PROXY_HOPS}), preset (${TRUST_PROXY_PRESETS.join(", ")}), or valid non-wildcard IP/CIDR`
    );
  }

  const normalizedEntries = entries.map((entry) => {
    const entryLower = entry.toLowerCase();
    return TRUST_PROXY_PRESETS.includes(entryLower) ? entryLower : entry;
  });

  return normalizedEntries.length === 1 ? normalizedEntries[0] : normalizedEntries;
}

const databaseUrl = requireEnv("DATABASE_URL", "postgresql://localhost:5432/test_db");
const jwtSecret = requireEnv("JWT_SECRET", "test-only-jwt-secret-key-do-not-use-in-prod");
const otpHashSecret = validateOtpHashSecret(nodeEnv, process.env.OTP_HASH_SECRET, jwtSecret);

const identityVerificationProvider = validateIdentityVerificationConfig(
  nodeEnv,
  process.env.IDENTITY_VERIFICATION_PROVIDER
);

const emailProvider = validateEmailProviderConfig(nodeEnv, process.env.EMAIL_PROVIDER, process.env);
const smsProvider = validateSmsProviderConfig(nodeEnv, process.env.SMS_PROVIDER, process.env);
const otpLength = validateOtpLength(process.env.OTP_LENGTH);
const trustProxy = validateTrustProxyConfig(process.env.TRUST_PROXY);

const identityVerificationSessionTtlMinutes = parsePositiveInt(
  process.env.IDENTITY_VERIFICATION_SESSION_TTL_MINUTES,
  15,
  "IDENTITY_VERIFICATION_SESSION_TTL_MINUTES"
);

const env = Object.freeze({
  nodeEnv,
  isProduction: nodeEnv === "production",
  isTest,
  appName: (process.env.APP_NAME || "College Placement Portal").trim(),
  port: Number(process.env.PORT) || 5001,
  trustProxy,
  databaseUrl,
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "1d",
  bcryptSaltRounds: Number(process.env.BCRYPT_SALT_ROUNDS) || 12,
  authLoginRateLimitMax: parsePositiveInt(
    process.env.AUTH_LOGIN_RATE_LIMIT_MAX,
    15,
    "AUTH_LOGIN_RATE_LIMIT_MAX"
  ),
  authLoginIpRateLimitMax: parsePositiveInt(
    process.env.AUTH_LOGIN_IP_RATE_LIMIT_MAX,
    60,
    "AUTH_LOGIN_IP_RATE_LIMIT_MAX"
  ),
  authLoginRateLimitWindowSeconds: parsePositiveInt(
    process.env.AUTH_LOGIN_RATE_LIMIT_WINDOW_SECONDS,
    900,
    "AUTH_LOGIN_RATE_LIMIT_WINDOW_SECONDS"
  ),
  authRegisterIpRateLimitMax: parsePositiveInt(
    process.env.AUTH_REGISTER_IP_RATE_LIMIT_MAX,
    20,
    "AUTH_REGISTER_IP_RATE_LIMIT_MAX"
  ),
  authRegisterRateLimitWindowSeconds: parsePositiveInt(
    process.env.AUTH_REGISTER_RATE_LIMIT_WINDOW_SECONDS,
    900,
    "AUTH_REGISTER_RATE_LIMIT_WINDOW_SECONDS"
  ),
  authPasswordChangeRateLimitMax: parsePositiveInt(
    process.env.AUTH_PASSWORD_CHANGE_RATE_LIMIT_MAX,
    10,
    "AUTH_PASSWORD_CHANGE_RATE_LIMIT_MAX"
  ),
  authPasswordChangeRateLimitWindowSeconds: parsePositiveInt(
    process.env.AUTH_PASSWORD_CHANGE_RATE_LIMIT_WINDOW_SECONDS,
    900,
    "AUTH_PASSWORD_CHANGE_RATE_LIMIT_WINDOW_SECONDS"
  ),
  authPasswordResetOtpExpirySeconds: parsePositiveInt(
    process.env.AUTH_PASSWORD_RESET_OTP_EXPIRY_SECONDS,
    900,
    "AUTH_PASSWORD_RESET_OTP_EXPIRY_SECONDS"
  ),
  authPasswordResetMaxAttempts: parsePositiveInt(
    process.env.AUTH_PASSWORD_RESET_MAX_ATTEMPTS,
    5,
    "AUTH_PASSWORD_RESET_MAX_ATTEMPTS"
  ),
  authPasswordResetIpRateLimitMax: parsePositiveInt(
    process.env.AUTH_PASSWORD_RESET_IP_RATE_LIMIT_MAX,
    10,
    "AUTH_PASSWORD_RESET_IP_RATE_LIMIT_MAX"
  ),
  authPasswordResetIpRateLimitWindowSeconds: parsePositiveInt(
    process.env.AUTH_PASSWORD_RESET_IP_RATE_LIMIT_WINDOW_SECONDS,
    900,
    "AUTH_PASSWORD_RESET_IP_RATE_LIMIT_WINDOW_SECONDS"
  ),
  authPasswordResetEmailRateLimitMax: parsePositiveInt(
    process.env.AUTH_PASSWORD_RESET_EMAIL_RATE_LIMIT_MAX,
    5,
    "AUTH_PASSWORD_RESET_EMAIL_RATE_LIMIT_MAX"
  ),
  authPasswordResetEmailRateLimitWindowSeconds: parsePositiveInt(
    process.env.AUTH_PASSWORD_RESET_EMAIL_RATE_LIMIT_WINDOW_SECONDS,
    900,
    "AUTH_PASSWORD_RESET_EMAIL_RATE_LIMIT_WINDOW_SECONDS"
  ),
  corsOrigin: process.env.CORS_ORIGIN || "*",
  uploadDir: path.resolve(
    process.cwd(),
    process.env.UPLOAD_DIR || path.resolve(__dirname, "../../uploads")
  ),
  maxFileSizeBytes: Number(process.env.MAX_FILE_SIZE_BYTES) || 5 * 1024 * 1024,
  identityVerificationProvider,
  identityVerificationSessionTtlMinutes,
  identityVerificationSessionTtlMs: identityVerificationSessionTtlMinutes * 60 * 1000,
  otpHashSecret,
  otpLength,
  otpExpirySeconds: parsePositiveInt(process.env.OTP_EXPIRY_SECONDS, 300, "OTP_EXPIRY_SECONDS"),
  otpMaxAttempts: parsePositiveInt(process.env.OTP_MAX_ATTEMPTS, 5, "OTP_MAX_ATTEMPTS"),
  otpResendCooldownSeconds: parsePositiveInt(
    process.env.OTP_RESEND_COOLDOWN_SECONDS,
    60,
    "OTP_RESEND_COOLDOWN_SECONDS"
  ),
  otpMaxResends: parsePositiveInt(process.env.OTP_MAX_RESENDS, 5, "OTP_MAX_RESENDS"),
  otpResendWindowSeconds: parsePositiveInt(
    process.env.OTP_RESEND_WINDOW_SECONDS,
    3600,
    "OTP_RESEND_WINDOW_SECONDS"
  ),
  otpIpRateLimitMax: parsePositiveInt(
    process.env.OTP_IP_RATE_LIMIT_MAX,
    30,
    "OTP_IP_RATE_LIMIT_MAX"
  ),
  otpIpRateLimitWindowSeconds: parsePositiveInt(
    process.env.OTP_IP_RATE_LIMIT_WINDOW_SECONDS,
    900,
    "OTP_IP_RATE_LIMIT_WINDOW_SECONDS"
  ),
  otpCleanupBatchSize: parsePositiveInt(
    process.env.OTP_CLEANUP_BATCH_SIZE,
    DEFAULT_OTP_CLEANUP_BATCH_SIZE,
    "OTP_CLEANUP_BATCH_SIZE",
    { min: 1, max: MAX_OTP_CLEANUP_BATCH_SIZE }
  ),
  otpChallengeRetentionHours: parsePositiveInt(
    process.env.OTP_CHALLENGE_RETENTION_HOURS,
    DEFAULT_OTP_CHALLENGE_RETENTION_HOURS,
    "OTP_CHALLENGE_RETENTION_HOURS",
    { min: 1, max: MAX_OTP_CHALLENGE_RETENTION_HOURS }
  ),
  emailProvider,
  emailApiUrl: process.env.EMAIL_API_URL ? process.env.EMAIL_API_URL.trim() : null,
  emailApiKey: process.env.EMAIL_API_KEY ? process.env.EMAIL_API_KEY.trim() : null,
  emailFrom: process.env.EMAIL_FROM ? process.env.EMAIL_FROM.trim() : null,
  emailTimeoutMs: parsePositiveInt(process.env.EMAIL_TIMEOUT_MS, 5000, "EMAIL_TIMEOUT_MS", {
    min: MIN_HTTP_TIMEOUT_MS,
    max: MAX_HTTP_TIMEOUT_MS
  }),
  smsProvider,
  smsApiUrl: process.env.SMS_API_URL ? process.env.SMS_API_URL.trim() : null,
  smsApiKey: process.env.SMS_API_KEY ? process.env.SMS_API_KEY.trim() : null,
  smsSenderId: process.env.SMS_SENDER_ID ? process.env.SMS_SENDER_ID.trim() : null,
  smsTimeoutMs: parsePositiveInt(process.env.SMS_TIMEOUT_MS, 5000, "SMS_TIMEOUT_MS", {
    min: MIN_HTTP_TIMEOUT_MS,
    max: MAX_HTTP_TIMEOUT_MS
  }),
  FIXED_OTP_LENGTH,
  MAX_OTP_CLEANUP_BATCH_SIZE,
  DEFAULT_OTP_CLEANUP_BATCH_SIZE,
  MAX_OTP_CHALLENGE_RETENTION_HOURS,
  DEFAULT_OTP_CHALLENGE_RETENTION_HOURS,
  MIN_HTTP_TIMEOUT_MS,
  MAX_HTTP_TIMEOUT_MS,
  MAX_TRUST_PROXY_HOPS,
  SUPPORTED_IDENTITY_PROVIDERS,
  SUPPORTED_EMAIL_PROVIDERS,
  SUPPORTED_SMS_PROVIDERS,
  MOCK_ALLOWED_NODE_ENVS,
  normalizeNodeEnv,
  isMockEnvironmentAllowed,
  validateOtpHashSecret,
  validateOtpLength,
  validateTrustProxyConfig,
  validateIdentityVerificationConfig,
  validateEmailProviderConfig,
  validateSmsProviderConfig
});

module.exports = env;
