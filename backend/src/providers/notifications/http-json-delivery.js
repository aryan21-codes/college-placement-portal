const ApiError = require("../../utils/ApiError");

const MIN_GATEWAY_TIMEOUT_MS = 100;
const MAX_GATEWAY_TIMEOUT_MS = 30000;
const REJECTED_GATEWAY_STATUSES = new Set([
  "failed",
  "rejected",
  "error",
  "bounced",
  "undeliverable",
  "cancelled"
]);

/**
 * Validates that an HTTP gateway timeout stays within a safe bounded range (100ms - 30000ms).
 */
function validateGatewayTimeoutMs(timeoutMs) {
  if (
    !Number.isInteger(timeoutMs) ||
    timeoutMs < MIN_GATEWAY_TIMEOUT_MS ||
    timeoutMs > MAX_GATEWAY_TIMEOUT_MS
  ) {
    throw new Error(
      `CONFIGURATION_ERROR: Gateway timeoutMs must be an integer between ${MIN_GATEWAY_TIMEOUT_MS} and ${MAX_GATEWAY_TIMEOUT_MS} ms`
    );
  }
  return timeoutMs;
}

function extractGatewayAcceptanceId(payload) {
  const candidates = [payload.id, payload.messageId, payload.requestId];
  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim().length > 0 && candidate.trim().length <= 200) {
      return candidate.trim();
    }
    if (typeof candidate === "number" && Number.isFinite(candidate) && candidate > 0) {
      return String(candidate);
    }
  }
  return null;
}

/**
 * Sends a generic JSON POST request to an external OTP notification gateway and strictly validates
 * the HTTP acceptance receipt without logging secrets, OTPs, or raw provider payloads.
 *
 * NOTE: HTTP 2xx + an acceptance receipt ID confirms gateway acceptance only, not end-user
 * inbox or handset delivery receipt.
 */
async function postGatewayJsonRequest({
  fetchImpl,
  apiUrl,
  apiKey,
  timeoutMs,
  body,
  providerName,
  channelLabel,
  errorCode
}) {
  let response;
  try {
    response = await fetchImpl(apiUrl, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs)
    });
  } catch (networkError) {
    const safeReason =
      networkError?.name === "TimeoutError"
        ? "GATEWAY_TIMEOUT"
        : networkError?.name || "NETWORK_ERROR";
    throw ApiError.serviceUnavailable(
      `Failed to contact ${channelLabel} OTP gateway`,
      errorCode,
      { reason: safeReason }
    );
  }

  const statusCode = response?.status;
  if (
    !response ||
    response.ok !== true ||
    typeof statusCode !== "number" ||
    statusCode < 200 ||
    statusCode >= 300
  ) {
    throw ApiError.serviceUnavailable(
      `${channelLabel} OTP gateway rejected request`,
      errorCode,
      { providerStatus: typeof statusCode === "number" ? statusCode : null }
    );
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw ApiError.serviceUnavailable(
      `${channelLabel} OTP gateway returned invalid JSON response`,
      errorCode,
      { providerStatus: statusCode, reason: "INVALID_JSON_RESPONSE" }
    );
  }

  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw ApiError.serviceUnavailable(
      `${channelLabel} OTP gateway returned malformed response`,
      errorCode,
      { providerStatus: statusCode, reason: "INVALID_RESPONSE_PAYLOAD" }
    );
  }

  const statusText = typeof payload.status === "string" ? payload.status.trim().toLowerCase() : "";
  const explicitlyRejected =
    payload.accepted === false ||
    payload.delivered === false ||
    payload.ok === false ||
    payload.success === false ||
    Boolean(payload.error) ||
    REJECTED_GATEWAY_STATUSES.has(statusText);

  if (explicitlyRejected) {
    throw ApiError.serviceUnavailable(
      `${channelLabel} OTP gateway reported delivery rejection`,
      errorCode,
      { providerStatus: statusCode, reason: "GATEWAY_REPORTED_REJECTION" }
    );
  }

  const messageId = extractGatewayAcceptanceId(payload);
  if (!messageId) {
    throw ApiError.serviceUnavailable(
      `${channelLabel} OTP gateway response omitted acceptance identifier`,
      errorCode,
      { providerStatus: statusCode, reason: "MISSING_ACCEPTANCE_ID" }
    );
  }

  return {
    accepted: true,
    acceptanceStatus: "GATEWAY_ACCEPTED",
    provider: providerName,
    messageId
  };
}

module.exports = {
  MIN_GATEWAY_TIMEOUT_MS,
  MAX_GATEWAY_TIMEOUT_MS,
  validateGatewayTimeoutMs,
  postGatewayJsonRequest
};
