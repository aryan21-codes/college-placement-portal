const crypto = require("crypto");
const env = require("../../config/env");
const ApiError = require("../../utils/ApiError");
const {
  validateGatewayTimeoutMs,
  postGatewayJsonRequest
} = require("./http-json-delivery");

const MOCK_SMS_PROVIDER_NAME = "MOCK_SMS_PROVIDER";
const HTTP_SMS_PROVIDER_NAME = "HTTP_SMS_PROVIDER";

// Process-local controlled test inbox used ONLY by MockSmsDeliveryProvider in dev/test.
// Plaintext OTPs are never logged or returned in API responses.
const mockSmsOutbox = new Map();

function resolveRuntimeNodeEnv(explicitNodeEnv) {
  if (explicitNodeEnv !== undefined) {
    return explicitNodeEnv;
  }
  return process.env.NODE_ENV !== undefined ? process.env.NODE_ENV : env.nodeEnv;
}

function assertMockSmsEnvAllowed(nodeEnvCandidate, forceProduction = false) {
  const normalized = env.normalizeNodeEnv(nodeEnvCandidate);
  if (forceProduction || !env.isMockEnvironmentAllowed(normalized)) {
    throw new Error(
      `SECURITY_ERROR: MockSmsDeliveryProvider is permitted only when NODE_ENV is explicitly development or test (received NODE_ENV="${normalized || "unset"}")`
    );
  }
}

function buildOtpSmsContent({
  appName = env.appName,
  purposeLabel,
  otp,
  expiryMinutes
}) {
  return `${appName}: Your ${purposeLabel} OTP is ${otp}. Valid for ${expiryMinutes} minute(s). Do not share this code with anyone.`;
}

/**
 * Base interface for transactional OTP SMS delivery providers.
 */
class SmsDeliveryProvider {
  getProviderName() {
    throw new Error("SmsDeliveryProvider.getProviderName() must be implemented");
  }

  isMock() {
    return false;
  }

  /**
   * Submits a transactional OTP SMS to the configured provider.
   * Must throw on failure and must never log plaintext OTP values or secrets.
   * Note: Gateway acceptance (`accepted: true`, `acceptanceStatus: "GATEWAY_ACCEPTED"`) does not
   * prove recipient handset delivery unless `delivered: true` is explicitly confirmed or simulated in mock mode.
   * @param {{ to: string, otp: string, purposeLabel: string, expiryMinutes: number, challengeId: string }} _params
   * @returns {Promise<{ accepted: true, acceptanceStatus: string, provider: string, messageId: string, delivered?: boolean, simulated?: boolean }>}
   */
  async sendOtpSms(_params) {
    throw new Error("SmsDeliveryProvider.sendOtpSms() must be implemented");
  }
}

/**
 * Generic HTTP JSON SMS OTP gateway adapter (NOT a vendor-specific SDK or live-tested integration).
 *
 * Expected gateway contract:
 *   POST SMS_API_URL
 *   Headers:
 *     Content-Type: application/json
 *     Authorization: Bearer <SMS_API_KEY>
 *   JSON Request Body:
 *     { senderId, to, message, metadata: { challengeId, category: "CONTACT_OTP_VERIFICATION" } }
 *   Expected 2xx JSON Response:
 *     { id | messageId | requestId: string } (without error/rejection flags)
 *
 * NOTE: A valid 2xx response confirms HTTP gateway acceptance only, not end-user handset delivery.
 */
class HttpSmsDeliveryProvider extends SmsDeliveryProvider {
  constructor(options = {}) {
    super();
    this.apiUrl = options.apiUrl ?? env.smsApiUrl;
    this.apiKey = options.apiKey ?? env.smsApiKey;
    this.senderId = options.senderId ?? env.smsSenderId;
    this.timeoutMs = validateGatewayTimeoutMs(options.timeoutMs ?? env.smsTimeoutMs);
    this.appName = options.appName ?? env.appName;
    this.fetchImpl = options.fetchImpl ?? global.fetch;

    if (!this.apiUrl || !this.apiKey || !this.senderId) {
      throw new Error(
        "CONFIGURATION_ERROR: HttpSmsDeliveryProvider requires apiUrl, apiKey, and senderId"
      );
    }
    if (typeof this.fetchImpl !== "function") {
      throw new Error("CONFIGURATION_ERROR: Fetch implementation is unavailable for SMS delivery");
    }
  }

  getProviderName() {
    return HTTP_SMS_PROVIDER_NAME;
  }

  async sendOtpSms({ to, otp, purposeLabel, expiryMinutes, challengeId }) {
    const message = buildOtpSmsContent({
      appName: this.appName,
      purposeLabel,
      otp,
      expiryMinutes
    });

    return postGatewayJsonRequest({
      fetchImpl: this.fetchImpl,
      apiUrl: this.apiUrl,
      apiKey: this.apiKey,
      timeoutMs: this.timeoutMs,
      providerName: HTTP_SMS_PROVIDER_NAME,
      channelLabel: "SMS",
      errorCode: "SMS_DELIVERY_FAILED",
      body: {
        senderId: this.senderId,
        to,
        message,
        metadata: {
          challengeId,
          category: "CONTACT_OTP_VERIFICATION"
        }
      }
    });
  }
}

/**
 * Explicitly enabled mock SMS delivery provider for development and automated tests only.
 * Simulates handset delivery in an in-memory test outbox; never logs OTPs or runs outside dev/test.
 */
class MockSmsDeliveryProvider extends SmsDeliveryProvider {
  constructor(options = {}) {
    super();
    const effectiveNodeEnv = Object.prototype.hasOwnProperty.call(options, "nodeEnv")
      ? options.nodeEnv
      : options.isProduction === true
        ? "production"
        : resolveRuntimeNodeEnv();
    assertMockSmsEnvAllowed(effectiveNodeEnv, options.isProduction === true);

    this.shouldFail = Boolean(options.shouldFail);
    this.appName = options.appName ?? env.appName;
  }

  getProviderName() {
    return MOCK_SMS_PROVIDER_NAME;
  }

  isMock() {
    return true;
  }

  async sendOtpSms({ to, otp, purposeLabel, expiryMinutes, challengeId }) {
    if (this.shouldFail) {
      throw ApiError.serviceUnavailable("Simulated SMS delivery failure", "SMS_DELIVERY_FAILED");
    }

    const normalizedTo = String(to).trim();
    const message = buildOtpSmsContent({
      appName: this.appName,
      purposeLabel,
      otp,
      expiryMinutes
    });

    mockSmsOutbox.set(normalizedTo, {
      to: normalizedTo,
      otp,
      purposeLabel,
      expiryMinutes,
      challengeId,
      message,
      sentAt: new Date()
    });

    return {
      accepted: true,
      delivered: true,
      simulated: true,
      acceptanceStatus: "MOCK_SIMULATED_DELIVERY",
      provider: MOCK_SMS_PROVIDER_NAME,
      messageId: `mock_sms_${crypto.randomUUID()}`
    };
  }
}

function createConfiguredSmsDeliveryProvider({
  providerName = env.smsProvider,
  nodeEnv,
  isProduction,
  apiUrl = env.smsApiUrl,
  apiKey = env.smsApiKey,
  senderId = env.smsSenderId,
  timeoutMs = env.smsTimeoutMs,
  fetchImpl
} = {}) {
  const normalized = String(providerName || "DISABLED").trim().toUpperCase();

  if (normalized === "DISABLED") {
    return null;
  }

  if (normalized === MOCK_SMS_PROVIDER_NAME) {
    const effectiveNodeEnv =
      nodeEnv !== undefined
        ? nodeEnv
        : isProduction === true
          ? "production"
          : resolveRuntimeNodeEnv();
    assertMockSmsEnvAllowed(effectiveNodeEnv, isProduction === true);
    return new MockSmsDeliveryProvider({ nodeEnv: effectiveNodeEnv, isProduction });
  }

  if (normalized === HTTP_SMS_PROVIDER_NAME) {
    return new HttpSmsDeliveryProvider({ apiUrl, apiKey, senderId, timeoutMs, fetchImpl });
  }

  throw new Error(`Unsupported SMS delivery provider: ${normalized}`);
}

/**
 * Controlled test helper for reading the last mock-delivered SMS OTP without exposing it over HTTP.
 * Refuses to execute outside development or test environments.
 */
function getLastDeliveredSmsOtpForTest(phoneNumber) {
  assertMockSmsEnvAllowed(resolveRuntimeNodeEnv());
  const normalized = String(phoneNumber || "").trim();
  return mockSmsOutbox.get(normalized) ?? null;
}

function clearDeliveredSmsOtpsForTest() {
  assertMockSmsEnvAllowed(resolveRuntimeNodeEnv());
  mockSmsOutbox.clear();
}

module.exports = {
  SmsDeliveryProvider,
  HttpSmsDeliveryProvider,
  MockSmsDeliveryProvider,
  MOCK_SMS_PROVIDER_NAME,
  HTTP_SMS_PROVIDER_NAME,
  buildOtpSmsContent,
  createConfiguredSmsDeliveryProvider,
  getLastDeliveredSmsOtpForTest,
  clearDeliveredSmsOtpsForTest
};
