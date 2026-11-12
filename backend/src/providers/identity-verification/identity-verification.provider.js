const env = require("../../config/env");

/**
 * Base contract for identity-verification providers.
 * All provider adapters must implement these methods without leaking
 * provider-specific logic into the domain service.
 */
class IdentityVerificationProvider {
  getProviderName() {
    throw new Error("IdentityVerificationProvider.getProviderName() must be implemented");
  }

  isMock() {
    return false;
  }

  /**
   * Initializes a verification session with the external or mock provider.
   * @returns {Promise<{ provider: string, providerTransactionId: string, expiresAt: Date, safeMetadata: object }>}
   */
  async createVerificationSession(_params) {
    throw new Error("IdentityVerificationProvider.createVerificationSession() must be implemented");
  }

  /**
   * Fetches or produces the provider verification result for an active session.
   * @returns {Promise<object>}
   */
  async getVerificationResult(_params) {
    throw new Error("IdentityVerificationProvider.getVerificationResult() must be implemented");
  }

  /**
   * Validates authenticity, session binding, and student binding of a provider response.
   * @returns {{ verified: boolean, verifiedFields?: object, providerTransactionId: string, failureCode?: string, failureReason?: string, safeMetadata: object }}
   */
  verifyProviderResponse(_params) {
    throw new Error("IdentityVerificationProvider.verifyProviderResponse() must be implemented");
  }

  /**
   * Optional compensating cleanup hook invoked when `createVerificationSession` succeeds
   * at the provider, but persisting the local pending session in PostgreSQL fails.
   *
   * How a real authorized provider adapter should handle cleanup:
   * - Call the provider's remote cancel/expire endpoint using bounded request timeouts
   *   and an idempotency key derived from `sessionId` / `providerTransactionId`.
   * - Treat "already cancelled", "already expired", or "not found" as idempotent success.
   * - Never log secrets, credentials, or sensitive student identity attributes on error.
   * - Let errors propagate cleanly or return `{ cancelled: false }`; the domain service
   *   catches and logs cleanup failures so the original database error is never masked.
   *
   * @param {{ sessionId: string, providerTransactionId?: string, studentId?: string, reason?: string }} _params
   * @returns {Promise<{ cancelled: boolean, ignored?: boolean }>}
   */
  async cancelVerificationSession(_params) {
    return { cancelled: false, ignored: true };
  }
}

/**
 * Resolves the active identity-verification provider from environment configuration.
 * Refuses to instantiate MOCK_PROVIDER outside development and test environments.
 */
function createConfiguredIdentityVerificationProvider({
  providerName = env.identityVerificationProvider,
  nodeEnv,
  isProduction,
  sessionTtlMs = env.identityVerificationSessionTtlMs
} = {}) {
  const normalized = String(providerName || "DISABLED").trim().toUpperCase();

  if (normalized === "DISABLED") {
    return null;
  }

  if (normalized === "MOCK_PROVIDER") {
    const effectiveNodeEnv =
      nodeEnv !== undefined
        ? nodeEnv
        : isProduction === true
          ? "production"
          : process.env.NODE_ENV !== undefined
            ? process.env.NODE_ENV
            : env.nodeEnv;
    const effectiveIsProduction =
      isProduction ?? env.normalizeNodeEnv(effectiveNodeEnv) === "production";

    if (effectiveIsProduction || !env.isMockEnvironmentAllowed(effectiveNodeEnv)) {
      throw new Error(
        `SECURITY_ERROR: MOCK_PROVIDER is permitted only in development or test environments (received NODE_ENV="${env.normalizeNodeEnv(effectiveNodeEnv) || "unset"}")`
      );
    }
    const {
      MockIdentityVerificationProvider
    } = require("./mock-identity-verification.provider");
    return new MockIdentityVerificationProvider({
      nodeEnv: effectiveNodeEnv,
      isProduction: effectiveIsProduction,
      sessionTtlMs
    });
  }

  throw new Error(`Unsupported identity verification provider: ${normalized}`);
}

module.exports = {
  IdentityVerificationProvider,
  createConfiguredIdentityVerificationProvider
};
