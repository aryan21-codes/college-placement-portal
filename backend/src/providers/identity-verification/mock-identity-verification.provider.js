const crypto = require("crypto");
const env = require("../../config/env");
const ApiError = require("../../utils/ApiError");
const { IdentityVerificationProvider } = require("./identity-verification.provider");

const MOCK_PROVIDER_NAME = "MOCK_PROVIDER";

function normalizeMockDateOfBirth(dateValue) {
  if (dateValue instanceof Date && !Number.isNaN(dateValue.getTime())) {
    return dateValue.toISOString().slice(0, 10);
  }
  return dateValue;
}

/**
 * Simulated identity verification provider for development and automated testing.
 * Never permitted outside development/test environments and never stores sensitive identity numbers.
 */
class MockIdentityVerificationProvider extends IdentityVerificationProvider {
  constructor(options = {}) {
    super();
    const effectiveNodeEnv =
      options.nodeEnv !== undefined
        ? options.nodeEnv
        : options.isProduction === true
          ? "production"
          : process.env.NODE_ENV !== undefined
            ? process.env.NODE_ENV
            : env.nodeEnv;
    const isProduction =
      options.isProduction ?? env.normalizeNodeEnv(effectiveNodeEnv) === "production";
    if (isProduction || !env.isMockEnvironmentAllowed(effectiveNodeEnv)) {
      throw new Error(
        `SECURITY_ERROR: MockIdentityVerificationProvider is permitted only in development or test environments (received NODE_ENV="${env.normalizeNodeEnv(effectiveNodeEnv) || "unset"}")`
      );
    }

    this.sessionTtlMs = options.sessionTtlMs ?? env.identityVerificationSessionTtlMs;
    this.scenario = options.scenario ?? "SUCCESS";
    this.failureCode = options.failureCode ?? "MOCK_VERIFICATION_REJECTED";
    this.failureReason =
      options.failureReason ?? "Simulated identity verification failure by mock provider";
  }

  getProviderName() {
    return MOCK_PROVIDER_NAME;
  }

  isMock() {
    return true;
  }

  async createVerificationSession({ sessionId, student }) {
    if (!sessionId || !student?.id) {
      throw ApiError.badRequest("Session ID and student context are required");
    }

    const providerTransactionId = `mock_txn_${crypto.randomUUID()}`;
    const expiresAt = new Date(Date.now() + this.sessionTtlMs);

    return {
      provider: MOCK_PROVIDER_NAME,
      providerTransactionId,
      expiresAt,
      safeMetadata: {
        providerType: "MOCK",
        demoMode: true,
        sessionRef: sessionId,
        simulatedNotice: "Demo verification session (mock provider)"
      }
    };
  }

  /**
   * Simple stateless cleanup for the mock adapter when database persistence fails.
   * Real provider adapters must call their remote cancel/expire API idempotently.
   */
  async cancelVerificationSession({ sessionId, providerTransactionId } = {}) {
    return {
      cancelled: true,
      provider: MOCK_PROVIDER_NAME,
      sessionId: sessionId ?? null,
      providerTransactionId: providerTransactionId ?? null
    };
  }

  async getVerificationResult({ session, student }) {
    if (!session || !student) {
      throw ApiError.badRequest("Session and student context are required");
    }

    if (this.scenario === "PROVIDER_FAILURE") {
      return {
        provider: MOCK_PROVIDER_NAME,
        sessionId: session.id,
        studentId: student.id,
        providerTransactionId: session.providerTransactionId,
        status: "FAILED",
        failureCode: this.failureCode,
        failureReason: this.failureReason,
        safeMetadata: {
          providerType: "MOCK",
          demoMode: true,
          outcome: "SIMULATED_FAILURE"
        }
      };
    }

    if (this.scenario === "STUDENT_MISMATCH") {
      return {
        provider: MOCK_PROVIDER_NAME,
        sessionId: session.id,
        studentId: "00000000-0000-0000-0000-000000000000",
        providerTransactionId: session.providerTransactionId,
        status: "VERIFIED",
        verifiedIdentity: {
          fullName: student.name,
          dateOfBirth: normalizeMockDateOfBirth(student.dateOfBirth),
          gender: student.gender
        },
        safeMetadata: {
          providerType: "MOCK",
          demoMode: true,
          outcome: "SIMULATED_MISMATCH"
        }
      };
    }

    if (this.scenario === "SESSION_MISMATCH") {
      return {
        provider: MOCK_PROVIDER_NAME,
        sessionId: "00000000-0000-0000-0000-000000000001",
        studentId: student.id,
        providerTransactionId: session.providerTransactionId,
        status: "VERIFIED",
        verifiedIdentity: {
          fullName: student.name,
          dateOfBirth: normalizeMockDateOfBirth(student.dateOfBirth),
          gender: student.gender
        },
        safeMetadata: {
          providerType: "MOCK",
          demoMode: true,
          outcome: "SIMULATED_SESSION_MISMATCH"
        }
      };
    }

    if (this.scenario === "TRANSACTION_MISMATCH") {
      return {
        provider: MOCK_PROVIDER_NAME,
        sessionId: session.id,
        studentId: student.id,
        providerTransactionId: "mock_txn_mismatched",
        status: "VERIFIED",
        verifiedIdentity: {
          fullName: student.name,
          dateOfBirth: normalizeMockDateOfBirth(student.dateOfBirth),
          gender: student.gender
        },
        safeMetadata: {
          providerType: "MOCK",
          demoMode: true,
          outcome: "SIMULATED_TXN_MISMATCH"
        }
      };
    }

    // Default SUCCESS scenario mirrors the student's existing profile data
    return {
      provider: MOCK_PROVIDER_NAME,
      sessionId: session.id,
      studentId: student.id,
      providerTransactionId: session.providerTransactionId,
      status: "VERIFIED",
      verifiedIdentity: {
        fullName: student.name,
        dateOfBirth: normalizeMockDateOfBirth(student.dateOfBirth),
        gender: student.gender
      },
      safeMetadata: {
        providerType: "MOCK",
        demoMode: true,
        outcome: "SIMULATED_SUCCESS",
        displayLabel: "Demo identity verified — mock provider"
      }
    };
  }

  verifyProviderResponse({ session, student, providerResponse }) {
    if (!providerResponse || typeof providerResponse !== "object") {
      throw ApiError.unprocessable(
        "Empty response received from identity verification provider",
        null,
        "INVALID_PROVIDER_RESPONSE"
      );
    }

    if (providerResponse.provider !== MOCK_PROVIDER_NAME) {
      throw ApiError.unprocessable(
        "Provider mismatch in verification response",
        null,
        "PROVIDER_RESPONSE_MISMATCH"
      );
    }

    if (providerResponse.sessionId !== session.id) {
      throw ApiError.unprocessable(
        "Verification response session ID does not match active session",
        null,
        "PROVIDER_SESSION_MISMATCH"
      );
    }

    if (providerResponse.studentId !== student.id) {
      throw ApiError.unprocessable(
        "Verification response student identity does not match session owner",
        null,
        "PROVIDER_STUDENT_MISMATCH"
      );
    }

    if (providerResponse.providerTransactionId !== session.providerTransactionId) {
      throw ApiError.unprocessable(
        "Verification response transaction ID does not match session transaction",
        null,
        "PROVIDER_TRANSACTION_MISMATCH"
      );
    }

    if (providerResponse.status !== "VERIFIED") {
      return {
        verified: false,
        providerTransactionId: providerResponse.providerTransactionId,
        failureCode: providerResponse.failureCode || "MOCK_VERIFICATION_FAILED",
        failureReason: providerResponse.failureReason || "Identity verification failed",
        safeMetadata: providerResponse.safeMetadata || { providerType: "MOCK", demoMode: true }
      };
    }

    const identity = providerResponse.verifiedIdentity || {};
    if (!identity.fullName || !identity.dateOfBirth || !identity.gender) {
      throw ApiError.unprocessable(
        "Verification response missing required identity attributes",
        null,
        "INCOMPLETE_PROVIDER_IDENTITY"
      );
    }

    return {
      verified: true,
      providerTransactionId: providerResponse.providerTransactionId,
      verifiedFields: {
        FULL_NAME: identity.fullName,
        DATE_OF_BIRTH: identity.dateOfBirth,
        GENDER: identity.gender
      },
      safeMetadata: providerResponse.safeMetadata || { providerType: "MOCK", demoMode: true }
    };
  }
}

module.exports = {
  MockIdentityVerificationProvider,
  MOCK_PROVIDER_NAME
};
