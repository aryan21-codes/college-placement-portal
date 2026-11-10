const crypto = require("crypto");
const defaultPrisma = require("../../config/prisma");
const env = require("../../config/env");
const ApiError = require("../../utils/ApiError");
const {
  createConfiguredIdentityVerificationProvider
} = require("../../providers/identity-verification/identity-verification.provider");
const {
  PROFILE_FIELD_POLICIES,
  STUDENT_PROFILE_INCLUDE,
  formatDateOnly,
  formatStudentProfile,
  recordAuditLog,
  resolveFieldStatus
} = require("../students/student.service");
const {
  IDENTITY_FIELDS,
  MOCK_DISPLAY_BADGE,
  MOCK_SHORT_BADGE,
  MOCK_VERIFICATION_SOURCE
} = require("./identity-verification.constants");

const MOCK_SESSION_NOTICE =
  "Demo verification session (mock provider) — simulated for development and testing only";

const TERMINAL_FAILURE_STATUSES = new Set(["FAILED", "EXPIRED", "CANCELLED"]);

const PUBLIC_FAILURE_MESSAGES = Object.freeze({
  SESSION_EXPIRED: "Verification session expired before completion",
  CANCELLED: "Identity verification session was cancelled",
  MOCK_VERIFICATION_REJECTED: "Simulated identity verification failure by mock provider",
  MOCK_VERIFICATION_FAILED: "Demo identity verification did not succeed",
  MOCK_IDENTITY_MISMATCH: "Demo verification fields must match the existing student profile",
  PROVIDER_STUDENT_MISMATCH: "Verification response student identity does not match session owner",
  PROVIDER_SESSION_MISMATCH: "Verification response session ID does not match active session",
  PROVIDER_TRANSACTION_MISMATCH: "Verification response transaction ID does not match session transaction",
  PROVIDER_RESPONSE_MISMATCH: "Provider mismatch in verification response",
  INVALID_PROVIDER_RESPONSE: "Invalid response received from identity verification provider",
  INCOMPLETE_PROVIDER_IDENTITY: "Verification response missing required identity attributes",
  INVALID_FULL_NAME: "Verified full name failed profile validation",
  INVALID_DATE_OF_BIRTH: "Verified date of birth failed profile validation",
  INVALID_GENDER: "Verified gender failed profile validation",
  PROVIDER_ERROR: "Identity verification could not be completed due to a provider error"
});

function resolveSafeFailureOutcome(rawCode) {
  const normalizedCode = typeof rawCode === "string" ? rawCode.trim().toUpperCase() : "";
  if (normalizedCode && PUBLIC_FAILURE_MESSAGES[normalizedCode]) {
    return {
      failureCode: normalizedCode,
      failureMessage: PUBLIC_FAILURE_MESSAGES[normalizedCode]
    };
  }
  return {
    failureCode: "PROVIDER_ERROR",
    failureMessage: PUBLIC_FAILURE_MESSAGES.PROVIDER_ERROR
  };
}

function scrubSensitiveText(value) {
  if (!value) {
    return null;
  }
  return String(value)
    .replace(/(?:bearer\s+)[A-Za-z0-9._~+/=-]+/gi, "Bearer [REDACTED]")
    .replace(/([a-z]+:\/\/)([^/\s:@]+):([^/\s@]+)@/gi, "$1[REDACTED]:[REDACTED]@")
    .replace(/((?:token|secret|password|apikey|api_key|key)=)([^\s&]+)/gi, "$1[REDACTED]")
    .replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, "[REDACTED_ID]")
    .slice(0, 300);
}

function pickSafeErrorDetails(details) {
  if (!details || typeof details !== "object") {
    return null;
  }
  const safe = {};
  if (typeof details.field === "string" && IDENTITY_FIELDS.includes(details.field)) {
    safe.field = details.field;
  }
  if (Array.isArray(details.missingFields)) {
    safe.missingFields = details.missingFields.filter((f) => IDENTITY_FIELDS.includes(f));
  }
  if (Array.isArray(details.mismatchedFields)) {
    safe.mismatchedFields = details.mismatchedFields.filter((f) => IDENTITY_FIELDS.includes(f));
  }
  return Object.keys(safe).length > 0 ? safe : null;
}

function sanitizeSession(session, isMockProvider = false) {
  if (!session) {
    return null;
  }

  const isMock = Boolean(isMockProvider || session.provider === MOCK_VERIFICATION_SOURCE);
  const isTerminalFailure = TERMINAL_FAILURE_STATUSES.has(session.status);
  const safeFailure = isTerminalFailure
    ? resolveSafeFailureOutcome(
        session.failureCode ||
          (session.status === "EXPIRED"
            ? "SESSION_EXPIRED"
            : session.status === "CANCELLED"
              ? "CANCELLED"
              : "PROVIDER_ERROR")
      )
    : { failureCode: null, failureMessage: null };

  return {
    id: session.id,
    status: session.status,
    provider: session.provider,
    isMock,
    expiresAt: session.expiresAt,
    completedAt: session.completedAt ?? null,
    failureCode: safeFailure.failureCode,
    failureMessage: safeFailure.failureMessage,
    notice: isMock ? MOCK_SESSION_NOTICE : null
  };
}

function assertProviderBindingMatchesSession(verificationResult, session) {
  if (!verificationResult || typeof verificationResult !== "object") {
    throw ApiError.unprocessable(
      PUBLIC_FAILURE_MESSAGES.INVALID_PROVIDER_RESPONSE,
      null,
      "INVALID_PROVIDER_RESPONSE"
    );
  }
  if (verificationResult.provider && verificationResult.provider !== session.provider) {
    throw ApiError.unprocessable(
      PUBLIC_FAILURE_MESSAGES.PROVIDER_RESPONSE_MISMATCH,
      null,
      "PROVIDER_RESPONSE_MISMATCH"
    );
  }
  if (verificationResult.sessionId && verificationResult.sessionId !== session.id) {
    throw ApiError.unprocessable(
      PUBLIC_FAILURE_MESSAGES.PROVIDER_SESSION_MISMATCH,
      null,
      "PROVIDER_SESSION_MISMATCH"
    );
  }
  if (verificationResult.studentId && verificationResult.studentId !== session.studentId) {
    throw ApiError.unprocessable(
      PUBLIC_FAILURE_MESSAGES.PROVIDER_STUDENT_MISMATCH,
      null,
      "PROVIDER_STUDENT_MISMATCH"
    );
  }
  if (
    verificationResult.providerTransactionId &&
    session.providerTransactionId &&
    verificationResult.providerTransactionId !== session.providerTransactionId
  ) {
    throw ApiError.unprocessable(
      PUBLIC_FAILURE_MESSAGES.PROVIDER_TRANSACTION_MISMATCH,
      null,
      "PROVIDER_TRANSACTION_MISMATCH"
    );
  }
}

function normalizeProviderDateOfBirth(rawDob) {
  if (rawDob instanceof Date) {
    if (Number.isNaN(rawDob.getTime())) {
      throw ApiError.unprocessable(
        "Invalid date of birth returned by identity verification provider",
        { field: "DATE_OF_BIRTH" },
        "INVALID_DATE_OF_BIRTH"
      );
    }
    return rawDob.toISOString().slice(0, 10);
  }

  if (typeof rawDob !== "string") {
    throw ApiError.unprocessable(
      "Date of birth returned by identity verification provider must be in YYYY-MM-DD format",
      { field: "DATE_OF_BIRTH" },
      "INVALID_DATE_OF_BIRTH"
    );
  }

  const trimmed = rawDob.trim();
  if (/^\d{4}-\d{2}-\d{2}T00:00:00(?:\.000)?(?:Z|[+-]00:00)$/i.test(trimmed)) {
    return trimmed.slice(0, 10);
  }
  return trimmed;
}

function parseProviderFieldWithPolicy(fieldName, rawValue, normalizer = null) {
  const prepared = normalizer ? normalizer(rawValue) : rawValue;
  try {
    return PROFILE_FIELD_POLICIES[fieldName].parseAndValidateValue(prepared);
  } catch (err) {
    if (err instanceof ApiError) {
      throw ApiError.unprocessable(err.message, { field: fieldName }, err.code);
    }
    throw err;
  }
}

function validateAndNormalizeVerifiedFields(verifiedFields, student, isMockProvider) {
  if (!verifiedFields || typeof verifiedFields !== "object") {
    throw ApiError.unprocessable(
      PUBLIC_FAILURE_MESSAGES.INCOMPLETE_PROVIDER_IDENTITY,
      null,
      "INCOMPLETE_PROVIDER_IDENTITY"
    );
  }

  const missingFields = IDENTITY_FIELDS.filter(
    (field) =>
      verifiedFields[field] === undefined ||
      verifiedFields[field] === null ||
      verifiedFields[field] === ""
  );
  if (missingFields.length > 0) {
    throw ApiError.unprocessable(
      PUBLIC_FAILURE_MESSAGES.INCOMPLETE_PROVIDER_IDENTITY,
      { missingFields },
      "INCOMPLETE_PROVIDER_IDENTITY"
    );
  }

  if (typeof verifiedFields.FULL_NAME !== "string") {
    throw ApiError.unprocessable(
      "Full name returned by identity verification provider must be a string",
      { field: "FULL_NAME" },
      "INVALID_FULL_NAME"
    );
  }

  if (typeof verifiedFields.GENDER !== "string") {
    throw ApiError.unprocessable(
      "Gender returned by identity verification provider must be a string",
      { field: "GENDER" },
      "INVALID_GENDER"
    );
  }

  const validatedFullName = parseProviderFieldWithPolicy("FULL_NAME", verifiedFields.FULL_NAME);
  const validatedDob = parseProviderFieldWithPolicy(
    "DATE_OF_BIRTH",
    verifiedFields.DATE_OF_BIRTH,
    normalizeProviderDateOfBirth
  );
  const validatedGender = parseProviderFieldWithPolicy("GENDER", verifiedFields.GENDER);

  if (isMockProvider) {
    const existingName = PROFILE_FIELD_POLICIES.FULL_NAME.parseAndValidateValue(student.name).normalized;
    const existingDob = formatDateOnly(student.dateOfBirth);
    const existingGender = PROFILE_FIELD_POLICIES.GENDER.parseAndValidateValue(student.gender).normalized;

    const mismatchedFields = [];
    if (validatedFullName.normalized !== existingName) {
      mismatchedFields.push("FULL_NAME");
    }
    if (validatedDob.normalized !== existingDob) {
      mismatchedFields.push("DATE_OF_BIRTH");
    }
    if (validatedGender.normalized !== existingGender) {
      mismatchedFields.push("GENDER");
    }

    if (mismatchedFields.length > 0) {
      throw ApiError.unprocessable(
        PUBLIC_FAILURE_MESSAGES.MOCK_IDENTITY_MISMATCH,
        { mismatchedFields },
        "MOCK_IDENTITY_MISMATCH"
      );
    }
  }

  return {
    normalizedValues: {
      FULL_NAME: validatedFullName.normalized,
      DATE_OF_BIRTH: validatedDob.normalized,
      GENDER: validatedGender.normalized
    },
    studentUpdateData: {
      name: validatedFullName.studentData.name,
      dateOfBirth: validatedDob.studentData.dateOfBirth,
      gender: validatedGender.studentData.gender
    }
  };
}

function getDisplayLabelsForSource(verificationSource, isVerified) {
  if (!isVerified) {
    return {
      displayBadge: null,
      displayShortBadge: null
    };
  }
  if (verificationSource === "MOCK_PROVIDER") {
    return {
      displayBadge: MOCK_DISPLAY_BADGE,
      displayShortBadge: MOCK_SHORT_BADGE
    };
  }
  return {
    displayBadge: `Identity verified (${verificationSource})`,
    displayShortBadge: "Identity verified"
  };
}

/**
 * Expires overdue PENDING sessions inside an existing transaction and audits each transition.
 */
async function expireOverduePendingSessions(tx, studentId, actor, ipAddress) {
  const now = new Date();
  const overdueSessions = await tx.identityVerificationSession.findMany({
    where: {
      studentId,
      status: "PENDING",
      expiresAt: { lte: now }
    },
    select: { id: true, provider: true, providerTransactionId: true }
  });

  if (overdueSessions.length === 0) {
    return 0;
  }

  const overdueIds = overdueSessions.map((entry) => entry.id);
  const updated = await tx.identityVerificationSession.updateMany({
    where: {
      id: { in: overdueIds },
      status: "PENDING"
    },
    data: {
      status: "EXPIRED",
      completedAt: now,
      failureCode: "SESSION_EXPIRED",
      failureReason: "Verification session expired before completion"
    }
  });

  if (updated.count > 0) {
    for (const entry of overdueSessions) {
      await recordAuditLog(tx, {
        actor,
        targetStudentId: studentId,
        entityType: "IdentityVerificationSession",
        entityId: entry.id,
        action: "IDENTITY_VERIFICATION_EXPIRED",
        metadata: {
          sessionId: entry.id,
          provider: entry.provider,
          providerTransactionId: entry.providerTransactionId
        },
        ipAddress
      });
    }
  }

  return updated.count;
}

/**
 * Creates an identity-verification service bound to a provider adapter via dependency injection.
 */
function createIdentityVerificationService({
  prisma = defaultPrisma,
  provider = createConfiguredIdentityVerificationProvider(),
  nodeEnv,
  isProduction,
  logger = console
} = {}) {
  function resolveEffectiveEnv() {
    if (nodeEnv !== undefined) {
      return nodeEnv;
    }
    if (isProduction === true) {
      return "production";
    }
    return process.env.NODE_ENV !== undefined ? process.env.NODE_ENV : env.nodeEnv;
  }

  function isMockProviderPermitted() {
    if (isProduction === true) {
      return false;
    }
    return env.isMockEnvironmentAllowed(resolveEffectiveEnv());
  }

  function logDiagnostic(event, details = {}) {
    if (!logger || typeof logger.error !== "function") {
      return;
    }
    logger.error("[IdentityVerification]", {
      event,
      ...details
    });
  }

  function assertProviderAvailable() {
    if (!provider) {
      throw ApiError.serviceUnavailable(
        "Identity verification provider is disabled in this environment",
        "IDENTITY_VERIFICATION_DISABLED"
      );
    }
    if (provider.isMock() && !isMockProviderPermitted()) {
      const normalizedEnv = env.normalizeNodeEnv(resolveEffectiveEnv());
      const code =
        normalizedEnv === "production" || isProduction === true
          ? "MOCK_PROVIDER_FORBIDDEN_IN_PRODUCTION"
          : "MOCK_PROVIDER_FORBIDDEN_IN_ENVIRONMENT";
      throw ApiError.serviceUnavailable(
        "Mock identity verification provider is permitted only in development or test environments",
        code
      );
    }
  }

  async function attemptProviderSessionCleanup(context) {
    const cleanupFn =
      typeof provider?.cancelVerificationSession === "function"
        ? provider.cancelVerificationSession.bind(provider)
        : typeof provider?.expireVerificationSession === "function"
          ? provider.expireVerificationSession.bind(provider)
          : null;

    if (!cleanupFn) {
      return;
    }

    try {
      await cleanupFn({
        sessionId: context.sessionId,
        providerTransactionId: context.providerTransactionId,
        studentId: context.studentId,
        reason: "Compensating cleanup after database persistence failure"
      });
    } catch (cleanupError) {
      // Never mask the original database error if provider compensation fails.
      logDiagnostic("provider_session_cleanup_failed", {
        sessionId: context.sessionId,
        provider: context.provider ?? provider?.getProviderName?.() ?? "UNKNOWN",
        cleanupErrorName: cleanupError?.name || "Error",
        cleanupErrorCode: cleanupError?.code || null,
        diagnostic: scrubSensitiveText(cleanupError?.message)
      });
    }
  }

  async function persistFailedSessionOutcome(session, actor, { failureCode, failureReason, safeMetadata }, ipAddress) {
    const now = new Date();
    return prisma.$transaction(async (tx) => {
      const claimed = await tx.identityVerificationSession.updateMany({
        where: {
          id: session.id,
          studentId: session.studentId,
          status: "PENDING",
          expiresAt: { gt: now }
        },
        data: {
          status: "FAILED",
          completedAt: now,
          failureCode,
          failureReason,
          metadata: safeMetadata
        }
      });

      if (claimed.count === 0) {
        return { claimed: false, session: null };
      }

      await recordAuditLog(tx, {
        actor,
        targetStudentId: session.studentId,
        entityType: "IdentityVerificationSession",
        entityId: session.id,
        action: "IDENTITY_VERIFICATION_FAILED",
        reason: failureReason,
        metadata: {
          sessionId: session.id,
          provider: session.provider,
          providerTransactionId: session.providerTransactionId,
          failureCode
        },
        ipAddress
      });

      const updated = await tx.identityVerificationSession.findUnique({
        where: { id: session.id }
      });

      return { claimed: true, session: updated };
    });
  }

  async function startVerification(actor, ipAddress = null) {
    if (actor.role !== "STUDENT" || !actor.studentId) {
      throw ApiError.forbidden(
        "Only student accounts can start student identity verification",
        "STUDENT_ONLY_OPERATION"
      );
    }

    assertProviderAvailable();

    const student = await prisma.student.findUnique({
      where: { id: actor.studentId },
      include: STUDENT_PROFILE_INCLUDE
    });

    if (!student) {
      throw ApiError.notFound("Student profile not found", "STUDENT_NOT_FOUND");
    }

    if (!student.user?.isActive) {
      throw ApiError.forbidden("Account is deactivated", "ACCOUNT_INACTIVE");
    }

    if (!student.name || !student.dateOfBirth || !student.gender) {
      throw ApiError.badRequest(
        "Full name, date of birth, and gender must be present on your profile before starting identity verification",
        null,
        "INCOMPLETE_IDENTITY_PROFILE"
      );
    }

    const identityStatuses = IDENTITY_FIELDS.map((field) =>
      resolveFieldStatus(field, student.fieldStatuses)
    );
    const alreadyVerified = identityStatuses.every(
      (status) => status.isVerified && status.isLocked
    );
    if (alreadyVerified) {
      throw ApiError.conflict(
        "Student identity fields are already verified and locked",
        "ALREADY_IDENTITY_VERIFIED"
      );
    }

    const sessionId = crypto.randomUUID();
    const providerSession = await provider.createVerificationSession({
      sessionId,
      student,
      initiatedBy: actor
    });

    try {
      const createdSession = await prisma.$transaction(async (tx) => {
        await expireOverduePendingSessions(tx, student.id, actor, ipAddress);

        const activePending = await tx.identityVerificationSession.findFirst({
          where: {
            studentId: student.id,
            status: "PENDING",
            expiresAt: { gt: new Date() }
          },
          select: { id: true }
        });

        if (activePending) {
          throw ApiError.conflict(
            "An active pending identity verification session already exists",
            "PENDING_VERIFICATION_SESSION_EXISTS",
            { existingSessionId: activePending.id }
          );
        }

        const session = await tx.identityVerificationSession.create({
          data: {
            id: sessionId,
            studentId: student.id,
            initiatedByUserId: actor.id,
            provider: providerSession.provider,
            status: "PENDING",
            providerTransactionId: providerSession.providerTransactionId,
            metadata: providerSession.safeMetadata ?? undefined,
            expiresAt: providerSession.expiresAt
          }
        });

        await recordAuditLog(tx, {
          actor,
          targetStudentId: student.id,
          entityType: "IdentityVerificationSession",
          entityId: session.id,
          action: "IDENTITY_VERIFICATION_STARTED",
          metadata: {
            sessionId: session.id,
            provider: session.provider,
            providerTransactionId: session.providerTransactionId,
            expiresAt: session.expiresAt.toISOString()
          },
          ipAddress
        });

        return session;
      });

      return {
        session: sanitizeSession(createdSession, provider.isMock()),
        isMock: provider.isMock(),
        notice: provider.isMock()
          ? "Demo verification session initialized using mock provider"
          : "Identity verification session initialized"
      };
    } catch (error) {
      await attemptProviderSessionCleanup({
        sessionId,
        provider: providerSession?.provider,
        providerTransactionId: providerSession?.providerTransactionId,
        studentId: student.id
      });

      if (error?.code === "P2002") {
        throw ApiError.conflict(
          "An active pending identity verification session already exists",
          "PENDING_VERIFICATION_SESSION_EXISTS"
        );
      }
      throw error;
    }
  }

  async function completeVerification(actor, sessionId, ipAddress = null) {
    if (actor.role !== "STUDENT" || !actor.studentId) {
      throw ApiError.forbidden(
        "Only student accounts can complete student identity verification",
        "STUDENT_ONLY_OPERATION"
      );
    }

    assertProviderAvailable();

    const session = await prisma.identityVerificationSession.findUnique({
      where: { id: sessionId },
      include: {
        student: {
          include: STUDENT_PROFILE_INCLUDE
        }
      }
    });

    if (!session) {
      throw ApiError.notFound("Identity verification session not found", "SESSION_NOT_FOUND");
    }

    if (session.studentId !== actor.studentId) {
      throw ApiError.forbidden(
        "You do not have permission to access this verification session",
        "SESSION_OWNERSHIP_VIOLATION"
      );
    }

    if (session.provider !== provider.getProviderName()) {
      throw ApiError.conflict(
        `Session belongs to provider "${session.provider}", not active provider "${provider.getProviderName()}"`,
        "PROVIDER_MISMATCH"
      );
    }

    if (session.status === "VERIFIED") {
      throw ApiError.conflict(
        "Identity verification session has already been completed",
        "SESSION_ALREADY_COMPLETED"
      );
    }

    if (session.status !== "PENDING") {
      throw ApiError.conflict(
        `Identity verification session cannot be completed while in ${session.status} state`,
        "SESSION_NOT_PENDING"
      );
    }

    const now = new Date();
    if (session.expiresAt <= now) {
      await prisma.$transaction(async (tx) => {
        const expired = await tx.identityVerificationSession.updateMany({
          where: {
            id: session.id,
            studentId: actor.studentId,
            status: "PENDING"
          },
          data: {
            status: "EXPIRED",
            completedAt: now,
            failureCode: "SESSION_EXPIRED",
            failureReason: PUBLIC_FAILURE_MESSAGES.SESSION_EXPIRED
          }
        });

        if (expired.count > 0) {
          await recordAuditLog(tx, {
            actor,
            targetStudentId: actor.studentId,
            entityType: "IdentityVerificationSession",
            entityId: session.id,
            action: "IDENTITY_VERIFICATION_EXPIRED",
            metadata: {
              sessionId: session.id,
              provider: session.provider,
              providerTransactionId: session.providerTransactionId
            },
            ipAddress
          });
        }
      });

      throw ApiError.gone(
        "Identity verification session has expired. Start a new session.",
        "SESSION_EXPIRED"
      );
    }

    let verificationResult;
    let validatedIdentity;
    try {
      const providerResponse = await provider.getVerificationResult({
        session,
        student: session.student
      });

      verificationResult = provider.verifyProviderResponse({
        session,
        student: session.student,
        providerResponse
      });

      assertProviderBindingMatchesSession(verificationResult, session);

      if (verificationResult.verified) {
        validatedIdentity = validateAndNormalizeVerifiedFields(
          verificationResult.verifiedFields,
          session.student,
          provider.isMock()
        );
      }
    } catch (error) {
      const rawCode = error instanceof ApiError ? error.code : "PROVIDER_ERROR";
      const safeFailure = resolveSafeFailureOutcome(rawCode);

      logDiagnostic("provider_verification_error", {
        sessionId: session.id,
        provider: session.provider,
        rawCode,
        statusCode: error instanceof ApiError ? error.statusCode : 500,
        errorName: error?.name || "Error",
        diagnostic: scrubSensitiveText(error?.message)
      });

      await persistFailedSessionOutcome(
        session,
        actor,
        {
          failureCode: safeFailure.failureCode,
          failureReason: safeFailure.failureMessage,
          safeMetadata: { provider: session.provider, errorCode: safeFailure.failureCode }
        },
        ipAddress
      );

      if (error instanceof ApiError) {
        throw ApiError.unprocessable(
          safeFailure.failureMessage,
          pickSafeErrorDetails(error.details),
          safeFailure.failureCode
        );
      }

      throw ApiError.serviceUnavailable(
        safeFailure.failureMessage,
        "IDENTITY_VERIFICATION_PROVIDER_ERROR"
      );
    }

    if (!verificationResult.verified) {
      const safeFailure = resolveSafeFailureOutcome(verificationResult.failureCode);

      if (
        verificationResult.failureReason &&
        verificationResult.failureReason !== safeFailure.failureMessage
      ) {
        logDiagnostic("provider_verification_rejected", {
          sessionId: session.id,
          provider: session.provider,
          rawCode: verificationResult.failureCode ?? null,
          diagnostic: scrubSensitiveText(verificationResult.failureReason)
        });
      }

      const persistedFailure = await persistFailedSessionOutcome(
        session,
        actor,
        {
          failureCode: safeFailure.failureCode,
          failureReason: safeFailure.failureMessage,
          safeMetadata: { provider: session.provider, errorCode: safeFailure.failureCode }
        },
        ipAddress
      );

      if (!persistedFailure.claimed) {
        throw ApiError.conflict(
          "Identity verification session was already processed",
          "SESSION_ALREADY_PROCESSED"
        );
      }

      throw ApiError.unprocessable(
        safeFailure.failureMessage,
        {
          sessionId: session.id,
          status: "FAILED",
          failureCode: safeFailure.failureCode
        },
        "IDENTITY_VERIFICATION_FAILED"
      );
    }

    const verificationSource = provider.getProviderName();
    const completionTime = new Date();

    const { completedSession, updatedStudent } = await prisma.$transaction(async (tx) => {
      // Optimistic conditional claim prevents double-completion across concurrent requests
      const claimed = await tx.identityVerificationSession.updateMany({
        where: {
          id: session.id,
          studentId: actor.studentId,
          status: "PENDING",
          expiresAt: { gt: completionTime }
        },
        data: {
          status: "VERIFIED",
          completedAt: completionTime,
          metadata: verificationResult.safeMetadata ?? undefined
        }
      });

      if (claimed.count === 0) {
        const latest = await tx.identityVerificationSession.findUnique({
          where: { id: session.id },
          select: { status: true, expiresAt: true }
        });
        if (latest && latest.expiresAt <= completionTime && latest.status === "PENDING") {
          throw ApiError.gone("Identity verification session has expired", "SESSION_EXPIRED");
        }
        throw ApiError.conflict(
          "Identity verification session has already been processed",
          "SESSION_ALREADY_PROCESSED"
        );
      }

      for (const fieldName of IDENTITY_FIELDS) {
        await tx.profileFieldStatus.upsert({
          where: {
            studentId_fieldName: {
              studentId: actor.studentId,
              fieldName
            }
          },
          update: {
            isVerified: true,
            isLocked: true,
            verificationSource,
            allowChangeRequest: false,
            verifiedAt: completionTime,
            verifiedById: actor.id
          },
          create: {
            studentId: actor.studentId,
            fieldName,
            isVerified: true,
            isLocked: true,
            verificationSource,
            allowChangeRequest: false,
            verifiedAt: completionTime,
            verifiedById: actor.id
          }
        });
      }

      await tx.student.update({
        where: { id: actor.studentId },
        data: {
          name: validatedIdentity.studentUpdateData.name,
          dateOfBirth: validatedIdentity.studentUpdateData.dateOfBirth,
          gender: validatedIdentity.studentUpdateData.gender,
          identityVerified: true
        }
      });

      await recordAuditLog(tx, {
        actor,
        targetStudentId: actor.studentId,
        entityType: "IdentityVerificationSession",
        entityId: session.id,
        action: "IDENTITY_VERIFICATION_COMPLETED",
        metadata: {
          sessionId: session.id,
          provider: verificationSource,
          providerTransactionId: verificationResult.providerTransactionId,
          lockedFields: IDENTITY_FIELDS,
          appliedFields: IDENTITY_FIELDS
        },
        ipAddress
      });

      const refreshedSession = await tx.identityVerificationSession.findUnique({
        where: { id: session.id }
      });

      const refreshedStudent = await tx.student.findUnique({
        where: { id: actor.studentId },
        include: STUDENT_PROFILE_INCLUDE
      });

      return {
        completedSession: refreshedSession,
        updatedStudent: refreshedStudent
      };
    });

    const labels = getDisplayLabelsForSource(verificationSource, true);

    return {
      session: sanitizeSession(completedSession, provider.isMock()),
      verificationStatus: "VERIFIED",
      verificationSource,
      isMock: provider.isMock(),
      displayBadge: labels.displayBadge,
      displayShortBadge: labels.displayShortBadge,
      profile: formatStudentProfile(updatedStudent)
    };
  }

  async function cancelVerification(actor, sessionId, { reason } = {}, ipAddress = null) {
    if (actor.role !== "STUDENT" && actor.role !== "ADMIN") {
      throw ApiError.forbidden(
        "Only the session owner or an administrator may cancel a verification session",
        "FORBIDDEN"
      );
    }

    const session = await prisma.identityVerificationSession.findUnique({
      where: { id: sessionId }
    });

    if (!session) {
      throw ApiError.notFound("Identity verification session not found", "SESSION_NOT_FOUND");
    }

    if (actor.role === "STUDENT" && session.studentId !== actor.studentId) {
      throw ApiError.forbidden(
        "You can only cancel your own verification session",
        "SESSION_OWNERSHIP_VIOLATION"
      );
    }

    const now = new Date();
    const cancelReason = reason || "Cancelled by requester";

    const cancelledSession = await prisma.$transaction(async (tx) => {
      const claimed = await tx.identityVerificationSession.updateMany({
        where: {
          id: session.id,
          status: "PENDING"
        },
        data: {
          status: "CANCELLED",
          completedAt: now,
          failureCode: "CANCELLED",
          failureReason: cancelReason
        }
      });

      if (claimed.count === 0) {
        throw ApiError.conflict(
          `Only pending sessions can be cancelled (current status: ${session.status})`,
          "SESSION_NOT_PENDING"
        );
      }

      await recordAuditLog(tx, {
        actor,
        targetStudentId: session.studentId,
        entityType: "IdentityVerificationSession",
        entityId: session.id,
        action: "IDENTITY_VERIFICATION_CANCELLED",
        reason: cancelReason,
        metadata: {
          sessionId: session.id,
          provider: session.provider
        },
        ipAddress
      });

      return tx.identityVerificationSession.findUnique({
        where: { id: session.id }
      });
    });

    return sanitizeSession(cancelledSession, Boolean(provider?.isMock()));
  }

  async function getVerificationStatus(actor) {
    if (actor.role !== "STUDENT" || !actor.studentId) {
      throw ApiError.forbidden(
        "Only student accounts can view their identity verification status",
        "STUDENT_ONLY_OPERATION"
      );
    }

    const { student, latestSession } = await prisma.$transaction(async (tx) => {
      await expireOverduePendingSessions(tx, actor.studentId, actor, null);

      const loadedStudent = await tx.student.findUnique({
        where: { id: actor.studentId },
        include: STUDENT_PROFILE_INCLUDE
      });

      if (!loadedStudent) {
        throw ApiError.notFound("Student profile not found", "STUDENT_NOT_FOUND");
      }

      const recentSession = await tx.identityVerificationSession.findFirst({
        where: { studentId: actor.studentId },
        orderBy: { createdAt: "desc" }
      });

      return {
        student: loadedStudent,
        latestSession: recentSession
      };
    });

    const formattedProfile = formatStudentProfile(student);
    const identityFields = {};
    for (const fieldName of IDENTITY_FIELDS) {
      identityFields[fieldName] = formattedProfile.fields[fieldName];
    }

    const allIdentityVerified = IDENTITY_FIELDS.every(
      (fieldName) => identityFields[fieldName].isVerified && identityFields[fieldName].isLocked
    );

    const activePendingSession =
      latestSession && latestSession.status === "PENDING" ? latestSession : null;

    let overallStatus = "UNVERIFIED";
    if (allIdentityVerified) {
      overallStatus = "VERIFIED";
    } else if (latestSession) {
      overallStatus = latestSession.status;
    }

    const verificationSource = allIdentityVerified
      ? identityFields.FULL_NAME.verificationSource
      : "NONE";
    const labels = getDisplayLabelsForSource(verificationSource, allIdentityVerified);

    const providerAvailable =
      Boolean(provider) && (!provider.isMock() || isMockProviderPermitted());
    const hasRequiredProfileFields = Boolean(
      student.name && student.dateOfBirth && student.gender
    );

    return {
      status: overallStatus,
      isVerified: allIdentityVerified,
      verificationSource,
      isMockProvider: Boolean(provider?.isMock()),
      providerConfigured: provider ? provider.getProviderName() : "DISABLED",
      displayBadge: labels.displayBadge,
      displayShortBadge: labels.displayShortBadge,
      canStartVerification:
        providerAvailable &&
        hasRequiredProfileFields &&
        !allIdentityVerified &&
        !activePendingSession,
      hasRequiredProfileFields,
      allowedChangeRequestFields: formattedProfile.allowedChangeRequestFields,
      identityFields,
      activeSession: sanitizeSession(activePendingSession, Boolean(provider?.isMock())),
      latestSession: sanitizeSession(latestSession, Boolean(provider?.isMock()))
    };
  }

  return {
    startVerification,
    completeVerification,
    cancelVerification,
    getVerificationStatus
  };
}

const defaultIdentityVerificationService = createIdentityVerificationService();

module.exports = {
  createIdentityVerificationService,
  sanitizeSession,
  resolveSafeFailureOutcome,
  validateAndNormalizeVerifiedFields,
  ...defaultIdentityVerificationService
};
