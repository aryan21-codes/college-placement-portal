const crypto = require("crypto");
const env = require("../../config/env");
const ApiError = require("../../utils/ApiError");
const {
  validateGatewayTimeoutMs,
  postGatewayJsonRequest
} = require("./http-json-delivery");

const MOCK_EMAIL_PROVIDER_NAME = "MOCK_EMAIL_PROVIDER";
const HTTP_EMAIL_PROVIDER_NAME = "HTTP_EMAIL_PROVIDER";

// Process-local controlled test inbox used ONLY by MockEmailDeliveryProvider in dev/test.
// Plaintext OTPs are never logged or returned in API responses.
const mockEmailOutbox = new Map();

function resolveRuntimeNodeEnv(explicitNodeEnv) {
  if (explicitNodeEnv !== undefined) {
    return explicitNodeEnv;
  }
  return process.env.NODE_ENV !== undefined ? process.env.NODE_ENV : env.nodeEnv;
}

function assertMockEmailEnvAllowed(nodeEnvCandidate, forceProduction = false) {
  const normalized = env.normalizeNodeEnv(nodeEnvCandidate);
  if (forceProduction || !env.isMockEnvironmentAllowed(normalized)) {
    throw new Error(
      `SECURITY_ERROR: MockEmailDeliveryProvider is permitted only when NODE_ENV is explicitly development or test (received NODE_ENV="${normalized || "unset"}")`
    );
  }
}

function buildOtpEmailContent({
  appName = env.appName,
  purposeLabel,
  otp,
  expiryMinutes
}) {
  const subject = `${appName} — ${purposeLabel} Code`;
  const text = [
    `${appName}: Your verification code for ${purposeLabel} is ${otp}.`,
    `This code expires in ${expiryMinutes} minute(s).`,
    "Do not share this verification code with anyone. Portal coordinators and support staff will never ask for it."
  ].join("\n");

  return { subject, text };
}

/**
 * Base interface for transactional OTP email delivery providers.
 */
class EmailDeliveryProvider {
  getProviderName() {
    throw new Error("EmailDeliveryProvider.getProviderName() must be implemented");
  }

  isMock() {
    return false;
  }

  /**
   * Submits a transactional OTP email to the configured provider.
   * Must throw on failure and must never log plaintext OTP values or secrets.
   * Note: Gateway acceptance (`accepted: true`, `acceptanceStatus: "GATEWAY_ACCEPTED"`) does not
   * prove recipient inbox delivery unless `delivered: true` is explicitly confirmed or simulated in mock mode.
   * @param {{ to: string, otp: string, purposeLabel: string, expiryMinutes: number, challengeId: string }} _params
   * @returns {Promise<{ accepted: true, acceptanceStatus: string, provider: string, messageId: string, delivered?: boolean, simulated?: boolean }>}
   */
  async sendOtpEmail(_params) {
    throw new Error("EmailDeliveryProvider.sendOtpEmail() must be implemented");
  }
}

/**
 * Generic HTTP JSON email OTP gateway adapter (NOT a vendor-specific SDK or live-tested integration).
 *
 * Expected gateway contract:
 *   POST EMAIL_API_URL
 *   Headers:
 *     Content-Type: application/json
 *     Authorization: Bearer <EMAIL_API_KEY>
 *   JSON Request Body:
 *     { from, to, subject, text, metadata: { challengeId, category: "CONTACT_OTP_VERIFICATION" } }
 *   Expected 2xx JSON Response:
 *     { id | messageId | requestId: string } (without error/rejection flags)
 *
 * NOTE: A valid 2xx response confirms HTTP gateway acceptance only, not recipient inbox delivery.
 */
class HttpEmailDeliveryProvider extends EmailDeliveryProvider {
  constructor(options = {}) {
    super();
    this.apiUrl = options.apiUrl ?? env.emailApiUrl;
    this.apiKey = options.apiKey ?? env.emailApiKey;
    this.from = options.from ?? env.emailFrom;
    this.timeoutMs = validateGatewayTimeoutMs(options.timeoutMs ?? env.emailTimeoutMs);
    this.appName = options.appName ?? env.appName;
    this.fetchImpl = options.fetchImpl ?? global.fetch;

    if (!this.apiUrl || !this.apiKey || !this.from) {
      throw new Error(
        "CONFIGURATION_ERROR: HttpEmailDeliveryProvider requires apiUrl, apiKey, and from"
      );
    }
    if (typeof this.fetchImpl !== "function") {
      throw new Error("CONFIGURATION_ERROR: Fetch implementation is unavailable for email delivery");
    }
  }

  getProviderName() {
    return HTTP_EMAIL_PROVIDER_NAME;
  }

  async sendOtpEmail({ to, otp, purposeLabel, expiryMinutes, challengeId }) {
    const content = buildOtpEmailContent({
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
      providerName: HTTP_EMAIL_PROVIDER_NAME,
      channelLabel: "email",
      errorCode: "EMAIL_DELIVERY_FAILED",
      body: {
        from: this.from,
        to,
        subject: content.subject,
        text: content.text,
        metadata: {
          challengeId,
          category: "CONTACT_OTP_VERIFICATION"
        }
      }
    });
  }
}

/**
 * Explicitly enabled mock email delivery provider for development and automated tests only.
 * Simulates recipient delivery in an in-memory test inbox; never logs OTPs or runs outside dev/test.
 */
class MockEmailDeliveryProvider extends EmailDeliveryProvider {
  constructor(options = {}) {
    super();
    const effectiveNodeEnv = Object.prototype.hasOwnProperty.call(options, "nodeEnv")
      ? options.nodeEnv
      : options.isProduction === true
        ? "production"
        : resolveRuntimeNodeEnv();
    assertMockEmailEnvAllowed(effectiveNodeEnv, options.isProduction === true);

    this.shouldFail = Boolean(options.shouldFail);
    this.appName = options.appName ?? env.appName;
  }

  getProviderName() {
    return MOCK_EMAIL_PROVIDER_NAME;
  }

  isMock() {
    return true;
  }

  async sendOtpEmail({ to, otp, purposeLabel, expiryMinutes, challengeId }) {
    if (this.shouldFail) {
      throw ApiError.serviceUnavailable(
        "Simulated email delivery failure",
        "EMAIL_DELIVERY_FAILED"
      );
    }

    const normalizedTo = String(to).trim().toLowerCase();
    const content = buildOtpEmailContent({
      appName: this.appName,
      purposeLabel,
      otp,
      expiryMinutes
    });

    mockEmailOutbox.set(normalizedTo, {
      to: normalizedTo,
      otp,
      purposeLabel,
      expiryMinutes,
      challengeId,
      subject: content.subject,
      text: content.text,
      sentAt: new Date()
    });

    return {
      accepted: true,
      delivered: true,
      simulated: true,
      acceptanceStatus: "MOCK_SIMULATED_DELIVERY",
      provider: MOCK_EMAIL_PROVIDER_NAME,
      messageId: `mock_email_${crypto.randomUUID()}`
    };
  }
}

function createConfiguredEmailDeliveryProvider({
  providerName = env.emailProvider,
  nodeEnv,
  isProduction,
  apiUrl = env.emailApiUrl,
  apiKey = env.emailApiKey,
  from = env.emailFrom,
  timeoutMs = env.emailTimeoutMs,
  fetchImpl
} = {}) {
  const normalized = String(providerName || "DISABLED").trim().toUpperCase();

  if (normalized === "DISABLED") {
    return null;
  }

  if (normalized === MOCK_EMAIL_PROVIDER_NAME) {
    const effectiveNodeEnv =
      nodeEnv !== undefined
        ? nodeEnv
        : isProduction === true
          ? "production"
          : resolveRuntimeNodeEnv();
    assertMockEmailEnvAllowed(effectiveNodeEnv, isProduction === true);
    return new MockEmailDeliveryProvider({ nodeEnv: effectiveNodeEnv, isProduction });
  }

  if (normalized === HTTP_EMAIL_PROVIDER_NAME) {
    return new HttpEmailDeliveryProvider({ apiUrl, apiKey, from, timeoutMs, fetchImpl });
  }

  throw new Error(`Unsupported email delivery provider: ${normalized}`);
}

/**
 * Controlled test helper for reading the last mock-delivered OTP without exposing it over HTTP.
 * Refuses to execute outside development or test environments.
 */
function getLastDeliveredEmailOtpForTest(email) {
  assertMockEmailEnvAllowed(resolveRuntimeNodeEnv());
  const normalized = String(email || "").trim().toLowerCase();
  return mockEmailOutbox.get(normalized) ?? null;
}

function clearDeliveredEmailOtpsForTest() {
  assertMockEmailEnvAllowed(resolveRuntimeNodeEnv());
  mockEmailOutbox.clear();
}

module.exports = {
  EmailDeliveryProvider,
  HttpEmailDeliveryProvider,
  MockEmailDeliveryProvider,
  MOCK_EMAIL_PROVIDER_NAME,
  HTTP_EMAIL_PROVIDER_NAME,
  buildOtpEmailContent,
  createConfiguredEmailDeliveryProvider,
  getLastDeliveredEmailOtpForTest,
  clearDeliveredEmailOtpsForTest
};
