const crypto = require("crypto");
const defaultPrisma = require("../../config/prisma");
const env = require("../../config/env");
const ApiError = require("../../utils/ApiError");
const { recordAuditLog } = require("../../utils/audit");
const {
  FIXED_OTP_LENGTH,
  OTP_CODE_REGEX,
  generateNumericOtp,
  normalizeOtpTarget,
  hashOtp,
  verifyOtpHash,
  hashRateLimitKey,
  maskContactTarget
} = require("../../utils/otp");
const {
  createConfiguredEmailDeliveryProvider
} = require("../../providers/notifications/email-delivery.provider");
const {
  createConfiguredSmsDeliveryProvider
} = require("../../providers/notifications/sms-delivery.provider");
const {
  CONTACT_FIELD_CONFIG,
  normalizeClientIp
} = require("./contact-verification.constants");

function sanitizeChallengeSummary(challenge, fieldConfig, now = new Date(), cooldownSeconds = 60) {
  if (!challenge) {
    return null;
  }

  const lastSentAt = challenge.lastSentAt ? new Date(challenge.lastSentAt) : null;
  const resendAvailableAt = lastSentAt
    ? new Date(lastSentAt.getTime() + cooldownSeconds * 1000)
    : null;
  const remainingAttempts =
    challenge.status === "PENDING"
      ? Math.max(0, challenge.maxAttempts - challenge.attempts)
      : 0;
  const isMockSimulated =
    challenge.providerAcceptanceStatus === "MOCK_SIMULATED_DELIVERY" ||
    challenge.deliveryProvider === "MOCK_EMAIL_PROVIDER" ||
    challenge.deliveryProvider === "MOCK_SMS_PROVIDER";
  const providerAccepted = Boolean(challenge.providerAcceptedAt || challenge.deliveredAt);
  const recipientDeliveryConfirmed = Boolean(challenge.deliveredAt && !isMockSimulated);

  return {
    challengeId: challenge.id,
    fieldName: fieldConfig.fieldName,
    channel: challenge.channel,
    status: challenge.status,
    maskedTarget: maskContactTarget(fieldConfig.purpose, challenge.target),
    providerAccepted,
    acceptanceStatus:
      challenge.providerAcceptanceStatus || (challenge.deliveredAt ? "CONFIRMED" : null),
    recipientDeliveryConfirmed,
    expiresAt: challenge.expiresAt,
    expiresInSeconds: Math.max(
      0,
      Math.round((new Date(challenge.expiresAt).getTime() - now.getTime()) / 1000)
    ),
    resendAvailableAt,
    cooldownSeconds,
    remainingAttempts
  };
}

function getContactConfigOrThrow(fieldName) {
  const config = CONTACT_FIELD_CONFIG[fieldName];
  if (!config) {
    throw ApiError.badRequest(
      `Unsupported contact verification field: ${fieldName}`,
      null,
      "INVALID_CONTACT_FIELD"
    );
  }
  return config;
}

/**
 * Atomic PostgreSQL-backed rate-limit bucket incrementer safe across multiple backend instances.
 */
function createPostgresRateLimiter(otpHashSecret) {
  return {
    async consume(prismaOrTx, { scope, identifier, windowSeconds, now = new Date() }) {
      if (typeof prismaOrTx.$queryRaw !== "function") {
        throw new Error(
          "PostgreSQL $queryRaw is required for distributed rate limiting"
        );
      }
      const key = `${scope}:${hashRateLimitKey(identifier, otpHashSecret)}`;
      const windowExpiresAt = new Date(now.getTime() + windowSeconds * 1000);

      const rows = await prismaOrTx.$queryRaw`
        INSERT INTO "OtpRateLimitBucket" ("key", "count", "windowStart", "expiresAt", "updatedAt")
        VALUES (
          ${key},
          1,
          (${now}::timestamptz AT TIME ZONE 'UTC'),
          (${windowExpiresAt}::timestamptz AT TIME ZONE 'UTC'),
          (${now}::timestamptz AT TIME ZONE 'UTC')
        )
        ON CONFLICT ("key") DO UPDATE
        SET
          "count" = CASE
            WHEN "OtpRateLimitBucket"."expiresAt" <= (${now}::timestamptz AT TIME ZONE 'UTC') THEN 1
            ELSE "OtpRateLimitBucket"."count" + 1
          END,
          "windowStart" = CASE
            WHEN "OtpRateLimitBucket"."expiresAt" <= (${now}::timestamptz AT TIME ZONE 'UTC')
              THEN (${now}::timestamptz AT TIME ZONE 'UTC')
            ELSE "OtpRateLimitBucket"."windowStart"
          END,
          "expiresAt" = CASE
            WHEN "OtpRateLimitBucket"."expiresAt" <= (${now}::timestamptz AT TIME ZONE 'UTC')
              THEN (${windowExpiresAt}::timestamptz AT TIME ZONE 'UTC')
            ELSE "OtpRateLimitBucket"."expiresAt"
          END,
          "updatedAt" = (${now}::timestamptz AT TIME ZONE 'UTC')
        RETURNING "count", "windowStart", "expiresAt";
      `;

      const row = rows[0];
      return {
        count: Number(row.count),
        windowStart: new Date(row.windowStart),
        expiresAt: new Date(row.expiresAt)
      };
    },

    async peek(prismaOrTx, { scope, identifier, now = new Date() }) {
      if (!prismaOrTx.otpRateLimitBucket?.findUnique) {
        return { count: 0, expiresAt: null };
      }
      const key = `${scope}:${hashRateLimitKey(identifier, otpHashSecret)}`;
      const row = await prismaOrTx.otpRateLimitBucket.findUnique({ where: { key } });
      if (!row || new Date(row.expiresAt) <= now) {
        return { count: 0, expiresAt: null };
      }
      return {
        count: Number(row.count),
        expiresAt: new Date(row.expiresAt)
      };
    }
  };
}

/**
 * Creates the Phase 2 contact OTP verification service with PostgreSQL persistence,
 * distributed PostgreSQL rate limiting, keyed HMAC hashing, and pluggable Email/SMS adapters.
 */
function createContactVerificationService({
  prisma = defaultPrisma,
  emailProvider = createConfiguredEmailDeliveryProvider(),
  smsProvider = createConfiguredSmsDeliveryProvider(),
  rateLimiter,
  nodeEnv,
  isProduction,
  logger = console,
  otpHashSecret = env.otpHashSecret,
  appName = env.appName,
  otpLength = env.otpLength,
  otpExpirySeconds = env.otpExpirySeconds,
  otpMaxAttempts = env.otpMaxAttempts,
  otpResendCooldownSeconds = env.otpResendCooldownSeconds,
  otpMaxResends = env.otpMaxResends,
  otpResendWindowSeconds = env.otpResendWindowSeconds,
  otpIpRateLimitMax = env.otpIpRateLimitMax,
  otpIpRateLimitWindowSeconds = env.otpIpRateLimitWindowSeconds,
  otpCleanupBatchSize = env.otpCleanupBatchSize,
  otpChallengeRetentionHours = env.otpChallengeRetentionHours
} = {}) {
  if (!Number.isInteger(otpLength) || otpLength !== FIXED_OTP_LENGTH) {
    throw new Error(
      `CONFIGURATION_ERROR: otpLength must equal ${FIXED_OTP_LENGTH} to match OTP validation policy (received ${otpLength})`
    );
  }
  const effectiveRateLimiter = rateLimiter || createPostgresRateLimiter(otpHashSecret);

  function resolveEffectiveEnv() {
    if (nodeEnv !== undefined) {
      return nodeEnv;
    }
    if (isProduction === true) {
      return "production";
    }
    return process.env.NODE_ENV !== undefined ? process.env.NODE_ENV : env.nodeEnv;
  }

  function isMockDeliveryPermitted() {
    if (isProduction === true) {
      return false;
    }
    return env.isMockEnvironmentAllowed(resolveEffectiveEnv());
  }

  function assertDeliveryProviderAvailable(channel) {
    const provider = channel === "EMAIL" ? emailProvider : smsProvider;
    const channelLabel = channel === "EMAIL" ? "Email" : "SMS";

    if (!provider) {
      throw ApiError.serviceUnavailable(
        `${channelLabel} OTP delivery provider is not configured in this environment`,
        "OTP_DELIVERY_PROVIDER_DISABLED"
      );
    }

    if (provider.isMock() && !isMockDeliveryPermitted()) {
      const normalizedEnv = env.normalizeNodeEnv(resolveEffectiveEnv());
      const code =
        normalizedEnv === "production" || isProduction === true
          ? "MOCK_DELIVERY_FORBIDDEN_IN_PRODUCTION"
          : "MOCK_DELIVERY_FORBIDDEN_IN_ENVIRONMENT";
      throw ApiError.serviceUnavailable(
        `Mock ${channelLabel} OTP delivery provider is permitted only when NODE_ENV is development or test`,
        code
      );
    }

    return provider;
  }

  function logSafeError(event, details = {}) {
    if (!logger || typeof logger.error !== "function") {
      return;
    }
    logger.error("[ContactVerification]", {
      event,
      ...details
    });
  }

  async function acquireStudentOtpAdvisoryLock(tx, targetStudentId) {
    if (typeof tx.$queryRaw === "function") {
      await tx.$queryRaw`SELECT (pg_advisory_xact_lock(2147480001, hashtext(${targetStudentId})) IS NULL) AS "locked"`;
    }
  }

  async function writeStandaloneAuditLog(entry) {
    try {
      await recordAuditLog(prisma, entry);
    } catch (auditErr) {
      logSafeError("audit_log_write_failed", {
        action: entry.action,
        errorName: auditErr?.name || "Error"
      });
    }
  }

  function resolveStudentActor(actorOrStudentId) {
    if (actorOrStudentId && typeof actorOrStudentId === "object") {
      return actorOrStudentId;
    }
    return {
      id: null,
      role: "STUDENT",
      studentId: actorOrStudentId
    };
  }

  async function loadVerifiedStudentContext(actorOrStudentId) {
    const actor = resolveStudentActor(actorOrStudentId);
    if (actor.role && actor.role !== "STUDENT") {
      throw ApiError.forbidden(
        "Only student accounts can verify student contact fields",
        "STUDENT_ONLY_OPERATION"
      );
    }
    if (!actor.studentId) {
      throw ApiError.notFound("Student profile not linked to this account", "STUDENT_PROFILE_MISSING");
    }

    const student = await prisma.student.findUnique({
      where: { id: actor.studentId },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            role: true,
            isActive: true,
            collegeId: true
          }
        },
        fieldStatuses: true
      }
    });

    if (!student) {
      throw ApiError.notFound("Student not found", "STUDENT_NOT_FOUND");
    }

    if (actor.id && student.userId !== actor.id) {
      throw ApiError.forbidden(
        "You do not have permission to verify another user's contact",
        "CONTACT_OWNERSHIP_VIOLATION"
      );
    }

    if (!student.user?.isActive) {
      throw ApiError.forbidden("Account is deactivated", "ACCOUNT_INACTIVE");
    }

    return {
      student,
      effectiveActor: {
        id: actor.id || student.userId,
        role: actor.role || student.user.role || "STUDENT",
        studentId: student.id
      }
    };
  }

  async function enforceIpRateLimit(scope, ipAddress, effectiveActor, fieldConfig, now) {
    const normalizedIp = normalizeClientIp(ipAddress);
    if (!normalizedIp) {
      return null;
    }
    const bucket = await effectiveRateLimiter.consume(prisma, {
      scope,
      identifier: `${scope}:${normalizedIp}`,
      windowSeconds: otpIpRateLimitWindowSeconds,
      now
    });

    if (bucket.count > otpIpRateLimitMax) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((bucket.expiresAt.getTime() - now.getTime()) / 1000)
      );
      await writeStandaloneAuditLog({
        actor: effectiveActor,
        targetStudentId: effectiveActor.studentId,
        entityType: "Student",
        entityId: effectiveActor.studentId,
        action: "OTP_RATE_LIMITED",
        fieldName: fieldConfig.fieldName,
        reason: "IP rate limit exceeded",
        metadata: {
          scope,
          purpose: fieldConfig.purpose,
          retryAfterSeconds
        },
        ipAddress: normalizedIp
      });

      throw ApiError.tooManyRequests(
        "Too many verification requests. Please try again later.",
        { retryAfterSeconds },
        "RATE_LIMIT_EXCEEDED"
      );
    }

    return normalizedIp;
  }

  /**
   * Issues or resends a contact verification OTP via persistent storage and configured Email/SMS adapter.
   */
  async function issueContactOtp(actorOrStudentId, fieldName, { ipAddress = null } = {}) {
    const fieldConfig = getContactConfigOrThrow(fieldName);
    const provider = assertDeliveryProviderAvailable(fieldConfig.channel);
    const { student, effectiveActor } = await loadVerifiedStudentContext(actorOrStudentId);

    const fieldStatus = student.fieldStatuses?.find((s) => s.fieldName === fieldConfig.fieldName);
    if (fieldStatus?.isLocked) {
      throw ApiError.forbidden(
        `Cannot issue verification code because ${fieldConfig.label} is locked by policy`,
        "FIELD_LOCKED"
      );
    }

    const rawTarget = fieldConfig.extractTarget(student);
    const normalizedTarget = normalizeOtpTarget(fieldConfig.purpose, rawTarget);
    if (!normalizedTarget) {
      throw ApiError.badRequest(fieldConfig.emptyMessage, null, "CONTACT_FIELD_EMPTY");
    }

    const now = new Date();
    const clientIp = await enforceIpRateLimit(
      "otp_send_ip",
      ipAddress,
      effectiveActor,
      fieldConfig,
      now
    );

    const otpPlaintext = generateNumericOtp(otpLength);
    const otpHash = hashOtp({
      otp: otpPlaintext,
      userId: effectiveActor.id,
      purpose: fieldConfig.purpose,
      target: normalizedTarget,
      secret: otpHashSecret
    });
    const expiresAt = new Date(now.getTime() + otpExpirySeconds * 1000);
    const maskedTarget = maskContactTarget(fieldConfig.purpose, normalizedTarget);

    let txOutcome;
    try {
      txOutcome = await prisma.$transaction(async (tx) => {
        // Acquire a canonical per-student advisory lock first so concurrent issuance, acceptance,
        // compensation, and confirmation transactions never invert Student <-> Challenge locks.
        await acquireStudentOtpAdvisoryLock(tx, student.id);
        if (typeof tx.$queryRaw === "function") {
          await tx.$queryRaw`SELECT "id" FROM "Student" WHERE "id" = ${student.id} FOR UPDATE`;
        }

        // Enforce cooldown for the same user, purpose, and target contact
        const latestSentForTarget = await tx.contactVerificationChallenge.findFirst({
          where: {
            userId: effectiveActor.id,
            purpose: fieldConfig.purpose,
            target: normalizedTarget,
            status: { not: "DELIVERY_FAILED" },
            lastSentAt: { not: null }
          },
          orderBy: { createdAt: "desc" }
        });

        if (latestSentForTarget?.lastSentAt) {
          const elapsedMs = Math.max(0, now.getTime() - new Date(latestSentForTarget.lastSentAt).getTime());
          const cooldownMs = otpResendCooldownSeconds * 1000;
          if (elapsedMs < cooldownMs) {
            const retryAfterSeconds = Math.min(
              otpResendCooldownSeconds,
              Math.max(1, Math.ceil((cooldownMs - elapsedMs) / 1000))
            );
            await recordAuditLog(tx, {
              actor: effectiveActor,
              targetStudentId: student.id,
              entityType: "ContactVerificationChallenge",
              entityId: latestSentForTarget.id,
              action: "OTP_RESEND_REJECTED",
              fieldName: fieldConfig.fieldName,
              reason: "Resend cooldown active",
              metadata: {
                purpose: fieldConfig.purpose,
                channel: fieldConfig.channel,
                maskedTarget,
                retryAfterSeconds
              },
              ipAddress: clientIp
            });
            return { outcome: "COOLDOWN", retryAfterSeconds };
          }
        }

        // Enforce hourly distributed resend limits per user+purpose first, then per target,
        // so exceeded-user requests do not needlessly pollute unrelated target quotas and retryAfter
        // reflects the exact bucket that blocked the request.
        const userSendBucket = await effectiveRateLimiter.consume(tx, {
          scope: "otp_send_user",
          identifier: `${effectiveActor.id}:${fieldConfig.purpose}`,
          windowSeconds: otpResendWindowSeconds,
          now
        });

        if (userSendBucket.count > otpMaxResends) {
          const retryAfterSeconds = Math.max(
            1,
            Math.ceil((userSendBucket.expiresAt.getTime() - now.getTime()) / 1000)
          );
          await recordAuditLog(tx, {
            actor: effectiveActor,
            targetStudentId: student.id,
            entityType: "Student",
            entityId: student.id,
            action: "OTP_RESEND_REJECTED",
            fieldName: fieldConfig.fieldName,
            reason: "Hourly user OTP resend limit exceeded",
            metadata: {
              purpose: fieldConfig.purpose,
              channel: fieldConfig.channel,
              limitScope: "USER",
              maskedTarget,
              retryAfterSeconds
            },
            ipAddress: clientIp
          });
          return { outcome: "RESEND_LIMIT_EXCEEDED", retryAfterSeconds };
        }

        const targetSendBucket = await effectiveRateLimiter.consume(tx, {
          scope: "otp_send_target",
          identifier: `${fieldConfig.purpose}:${normalizedTarget}`,
          windowSeconds: otpResendWindowSeconds,
          now
        });

        if (targetSendBucket.count > otpMaxResends) {
          const retryAfterSeconds = Math.max(
            1,
            Math.ceil((targetSendBucket.expiresAt.getTime() - now.getTime()) / 1000)
          );
          await recordAuditLog(tx, {
            actor: effectiveActor,
            targetStudentId: student.id,
            entityType: "Student",
            entityId: student.id,
            action: "OTP_RESEND_REJECTED",
            fieldName: fieldConfig.fieldName,
            reason: "Hourly target OTP resend limit exceeded",
            metadata: {
              purpose: fieldConfig.purpose,
              channel: fieldConfig.channel,
              limitScope: "TARGET",
              maskedTarget,
              retryAfterSeconds
            },
            ipAddress: clientIp
          });
          return { outcome: "RESEND_LIMIT_EXCEEDED", retryAfterSeconds };
        }

        // Expire overdue pending challenges and supersede any remaining active challenges
        await tx.contactVerificationChallenge.updateMany({
          where: {
            userId: effectiveActor.id,
            purpose: fieldConfig.purpose,
            status: "PENDING",
            expiresAt: { lte: now }
          },
          data: {
            status: "EXPIRED"
          }
        });

        await tx.contactVerificationChallenge.updateMany({
          where: {
            userId: effectiveActor.id,
            purpose: fieldConfig.purpose,
            status: "PENDING"
          },
          data: {
            status: "SUPERSEDED",
            revokedReason: "Superseded by newly issued OTP"
          }
        });

        const sendCountUsed = Math.max(userSendBucket.count, targetSendBucket.count);
        const challenge = await tx.contactVerificationChallenge.create({
          data: {
            id: crypto.randomUUID(),
            userId: effectiveActor.id,
            studentId: student.id,
            purpose: fieldConfig.purpose,
            channel: fieldConfig.channel,
            target: normalizedTarget,
            otpHash,
            status: "PENDING",
            expiresAt,
            attempts: 0,
            maxAttempts: otpMaxAttempts,
            resendCount: Math.max(0, sendCountUsed - 1),
            lastSentAt: now,
            deliveryProvider: provider.getProviderName(),
            providerAcceptedAt: null,
            providerAcceptanceStatus: null,
            providerMessageId: null,
            deliveredAt: null
          }
        });

        await recordAuditLog(tx, {
          actor: effectiveActor,
          targetStudentId: student.id,
          entityType: "ContactVerificationChallenge",
          entityId: challenge.id,
          action: "OTP_REQUESTED",
          fieldName: fieldConfig.fieldName,
          metadata: {
            challengeId: challenge.id,
            purpose: fieldConfig.purpose,
            channel: fieldConfig.channel,
            maskedTarget,
            provider: provider.getProviderName(),
            expiresAt: expiresAt.toISOString()
          },
          ipAddress: clientIp
        });

        return {
          outcome: "CREATED",
          challenge,
          resendsRemaining: Math.max(0, otpMaxResends - sendCountUsed)
        };
      });
    } catch (error) {
      if (error?.code === "P2002") {
        throw ApiError.conflict(
          "Another verification code request is already in progress. Please try again.",
          "OTP_REQUEST_CONFLICT"
        );
      }
      throw error;
    }

    if (txOutcome.outcome === "COOLDOWN") {
      throw ApiError.tooManyRequests(
        `Please wait ${txOutcome.retryAfterSeconds} second(s) before requesting another verification code`,
        { retryAfterSeconds: txOutcome.retryAfterSeconds },
        "OTP_RESEND_COOLDOWN"
      );
    }

    if (txOutcome.outcome === "RESEND_LIMIT_EXCEEDED") {
      throw ApiError.tooManyRequests(
        "Maximum verification code send limit reached for this period. Please try again later.",
        { retryAfterSeconds: txOutcome.retryAfterSeconds },
        "OTP_RESEND_LIMIT_EXCEEDED"
      );
    }

    const { challenge, resendsRemaining } = txOutcome;
    const expiryMinutes = Math.max(1, Math.round(otpExpirySeconds / 60));

    // Submit outside the DB transaction; compensate immediately if provider rejects/fails acceptance
    let deliveryResult;
    try {
      if (fieldConfig.channel === "EMAIL") {
        deliveryResult = await provider.sendOtpEmail({
          to: normalizedTarget,
          otp: otpPlaintext,
          purposeLabel: fieldConfig.purposeLabel,
          expiryMinutes,
          challengeId: challenge.id
        });
      } else {
        deliveryResult = await provider.sendOtpSms({
          to: normalizedTarget,
          otp: otpPlaintext,
          purposeLabel: fieldConfig.purposeLabel,
          expiryMinutes,
          challengeId: challenge.id
        });
      }

      const isAcceptedResult = Boolean(
        deliveryResult && (deliveryResult.accepted === true || deliveryResult.delivered === true)
      );
      if (!isAcceptedResult) {
        throw ApiError.serviceUnavailable(
          `Provider did not accept verification ${fieldConfig.channel.toLowerCase()}`,
          fieldConfig.channel === "EMAIL" ? "EMAIL_DELIVERY_FAILED" : "SMS_DELIVERY_FAILED"
        );
      }
    } catch (deliveryError) {
      const safeErrorCode =
        deliveryError instanceof ApiError ? deliveryError.code : "OTP_DELIVERY_FAILED";

      logSafeError("otp_delivery_failed", {
        challengeId: challenge.id,
        purpose: fieldConfig.purpose,
        channel: fieldConfig.channel,
        provider: provider.getProviderName(),
        errorCode: safeErrorCode
      });

      await prisma.$transaction(async (tx) => {
        await acquireStudentOtpAdvisoryLock(tx, student.id);
        await tx.contactVerificationChallenge.updateMany({
          where: {
            id: challenge.id,
            status: "PENDING"
          },
          data: {
            status: "DELIVERY_FAILED",
            revokedReason: safeErrorCode
          }
        });

        await recordAuditLog(tx, {
          actor: effectiveActor,
          targetStudentId: student.id,
          entityType: "ContactVerificationChallenge",
          entityId: challenge.id,
          action: "OTP_DELIVERY_FAILED",
          fieldName: fieldConfig.fieldName,
          reason: safeErrorCode,
          metadata: {
            challengeId: challenge.id,
            purpose: fieldConfig.purpose,
            channel: fieldConfig.channel,
            provider: provider.getProviderName(),
            maskedTarget
          },
          ipAddress: clientIp
        });
      });

      throw ApiError.serviceUnavailable(
        `Unable to deliver verification code via ${fieldConfig.channel.toLowerCase()}. Please try again later.`,
        safeErrorCode
      );
    }

    const acceptedAt = new Date();
    const isSimulatedMock = Boolean(deliveryResult.simulated || provider.isMock());
    const acceptanceStatus =
      deliveryResult.acceptanceStatus ||
      (isSimulatedMock ? "MOCK_SIMULATED_DELIVERY" : "GATEWAY_ACCEPTED");
    const providerMessageId =
      deliveryResult.messageId !== undefined && deliveryResult.messageId !== null
        ? String(deliveryResult.messageId)
        : null;
    // Generic HTTP gateways confirm gateway acceptance only; deliveredAt stays null unless
    // recipient delivery is explicitly confirmed or simulated in dev/test mock mode.
    const confirmedDeliveryAt = deliveryResult.delivered === true ? acceptedAt : null;
    const recipientDeliveryConfirmed = Boolean(deliveryResult.delivered === true && !isSimulatedMock);

    const finalizedChallenge = await prisma.$transaction(async (tx) => {
      await acquireStudentOtpAdvisoryLock(tx, student.id);
      await tx.contactVerificationChallenge.updateMany({
        where: {
          id: challenge.id,
          status: "PENDING"
        },
        data: {
          providerAcceptedAt: acceptedAt,
          providerAcceptanceStatus: acceptanceStatus,
          providerMessageId,
          deliveredAt: confirmedDeliveryAt,
          lastSentAt: acceptedAt
        }
      });

      await recordAuditLog(tx, {
        actor: effectiveActor,
        targetStudentId: student.id,
        entityType: "ContactVerificationChallenge",
        entityId: challenge.id,
        action: recipientDeliveryConfirmed ? "OTP_DELIVERY_SUCCEEDED" : "OTP_PROVIDER_ACCEPTED",
        fieldName: fieldConfig.fieldName,
        metadata: {
          challengeId: challenge.id,
          purpose: fieldConfig.purpose,
          channel: fieldConfig.channel,
          provider: provider.getProviderName(),
          acceptanceStatus,
          providerMessageId,
          recipientDeliveryConfirmed,
          ...(isSimulatedMock ? { simulated: true } : {}),
          maskedTarget
        },
        ipAddress: clientIp
      });

      return tx.contactVerificationChallenge.findUnique({
        where: { id: challenge.id }
      });
    });

    return {
      ...sanitizeChallengeSummary(
        finalizedChallenge || {
          ...challenge,
          providerAcceptedAt: acceptedAt,
          providerAcceptanceStatus: acceptanceStatus,
          providerMessageId,
          deliveredAt: confirmedDeliveryAt,
          lastSentAt: acceptedAt
        },
        fieldConfig,
        acceptedAt,
        otpResendCooldownSeconds
      ),
      resendsRemaining
    };
  }

  /**
   * Verifies an OTP atomically, enforcing ownership, target binding, expiry, attempt limits, and single-use consumption.
   */
  async function confirmContactOtp(actorOrStudentId, { fieldName, otp }, { ipAddress = null } = {}) {
    const fieldConfig = getContactConfigOrThrow(fieldName);
    const { student, effectiveActor } = await loadVerifiedStudentContext(actorOrStudentId);

    const normalizedTarget = normalizeOtpTarget(
      fieldConfig.purpose,
      fieldConfig.extractTarget(student)
    );
    if (!normalizedTarget) {
      throw ApiError.badRequest(fieldConfig.emptyMessage, null, "CONTACT_FIELD_EMPTY");
    }

    const now = new Date();
    const normalizedIp = await enforceIpRateLimit(
      "otp_confirm_ip",
      ipAddress,
      effectiveActor,
      fieldConfig,
      now
    );

    const normalizedOtp = typeof otp === "string" ? otp.trim() : "";
    if (!OTP_CODE_REGEX.test(normalizedOtp)) {
      throw ApiError.badRequest(
        `OTP must be a ${FIXED_OTP_LENGTH}-digit code`,
        null,
        "INVALID_OTP_FORMAT"
      );
    }

    const maskedTarget = maskContactTarget(fieldConfig.purpose, normalizedTarget);

    const result = await prisma.$transaction(async (tx) => {
      await acquireStudentOtpAdvisoryLock(tx, student.id);
      let challenge;
      if (typeof tx.$queryRaw === "function") {
        const lockedRows = await tx.$queryRaw`
          SELECT *
          FROM "ContactVerificationChallenge"
          WHERE "userId" = ${effectiveActor.id}
            AND "purpose" = ${fieldConfig.purpose}::"OtpPurpose"
          ORDER BY "createdAt" DESC
          LIMIT 1
          FOR UPDATE;
        `;
        challenge = lockedRows[0] ?? null;
      } else {
        challenge = await tx.contactVerificationChallenge.findFirst({
          where: {
            userId: effectiveActor.id,
            purpose: fieldConfig.purpose
          },
          orderBy: { createdAt: "desc" }
        });
      }

      if (!challenge) {
        return { outcome: "NOT_FOUND" };
      }

      if (challenge.target !== normalizedTarget) {
        if (challenge.status === "PENDING") {
          await tx.contactVerificationChallenge.updateMany({
            where: { id: challenge.id, status: "PENDING" },
            data: { status: "REVOKED", revokedReason: "TARGET_CONTACT_CHANGED" }
          });
        }
        await recordAuditLog(tx, {
          actor: effectiveActor,
          targetStudentId: student.id,
          entityType: "ContactVerificationChallenge",
          entityId: challenge.id,
          action: "OTP_REPLAY_REJECTED",
          fieldName: fieldConfig.fieldName,
          reason: "Target contact mismatch",
          metadata: {
            challengeId: challenge.id,
            purpose: fieldConfig.purpose,
            maskedTarget
          },
          ipAddress: normalizedIp
        });
        return { outcome: "TARGET_MISMATCH" };
      }

      if (challenge.status === "CONSUMED") {
        await recordAuditLog(tx, {
          actor: effectiveActor,
          targetStudentId: student.id,
          entityType: "ContactVerificationChallenge",
          entityId: challenge.id,
          action: "OTP_REPLAY_REJECTED",
          fieldName: fieldConfig.fieldName,
          reason: "OTP already consumed",
          metadata: {
            challengeId: challenge.id,
            purpose: fieldConfig.purpose,
            maskedTarget
          },
          ipAddress: normalizedIp
        });
        return { outcome: "ALREADY_USED" };
      }

      if (challenge.status === "REVOKED" || challenge.status === "SUPERSEDED") {
        await recordAuditLog(tx, {
          actor: effectiveActor,
          targetStudentId: student.id,
          entityType: "ContactVerificationChallenge",
          entityId: challenge.id,
          action: "OTP_REPLAY_REJECTED",
          fieldName: fieldConfig.fieldName,
          reason: `Challenge in ${challenge.status} state`,
          metadata: {
            challengeId: challenge.id,
            purpose: fieldConfig.purpose,
            maskedTarget
          },
          ipAddress: normalizedIp
        });
        return { outcome: "NOT_ACTIVE" };
      }

      if (challenge.status === "DELIVERY_FAILED") {
        return { outcome: "NOT_DELIVERED" };
      }

      if (
        challenge.status === "EXPIRED" ||
        (challenge.status === "PENDING" && new Date(challenge.expiresAt) <= now)
      ) {
        if (challenge.status === "PENDING") {
          await tx.contactVerificationChallenge.updateMany({
            where: { id: challenge.id, status: "PENDING" },
            data: { status: "EXPIRED" }
          });
        }
        await recordAuditLog(tx, {
          actor: effectiveActor,
          targetStudentId: student.id,
          entityType: "ContactVerificationChallenge",
          entityId: challenge.id,
          action: "OTP_EXPIRED",
          fieldName: fieldConfig.fieldName,
          reason: "Verification code expired",
          metadata: {
            challengeId: challenge.id,
            purpose: fieldConfig.purpose,
            maskedTarget
          },
          ipAddress: normalizedIp
        });
        return { outcome: "EXPIRED" };
      }

      if (
        challenge.status === "MAX_ATTEMPTS_EXCEEDED" ||
        challenge.attempts >= challenge.maxAttempts
      ) {
        if (challenge.status === "PENDING") {
          await tx.contactVerificationChallenge.updateMany({
            where: { id: challenge.id, status: "PENDING" },
            data: { status: "MAX_ATTEMPTS_EXCEEDED" }
          });
        }
        await recordAuditLog(tx, {
          actor: effectiveActor,
          targetStudentId: student.id,
          entityType: "ContactVerificationChallenge",
          entityId: challenge.id,
          action: "OTP_ATTEMPT_LIMIT_EXCEEDED",
          fieldName: fieldConfig.fieldName,
          reason: "Maximum verification attempts reached",
          metadata: {
            challengeId: challenge.id,
            purpose: fieldConfig.purpose,
            maskedTarget,
            attempts: challenge.attempts,
            maxAttempts: challenge.maxAttempts
          },
          ipAddress: normalizedIp
        });
        return { outcome: "MAX_ATTEMPTS" };
      }

      if (!challenge.providerAcceptedAt && !challenge.deliveredAt) {
        return { outcome: "NOT_ACCEPTED" };
      }

      const otpMatches = verifyOtpHash({
        otp: normalizedOtp,
        storedHash: challenge.otpHash,
        userId: effectiveActor.id,
        purpose: fieldConfig.purpose,
        target: normalizedTarget,
        secret: otpHashSecret
      });

      if (!otpMatches) {
        const nextAttempts = challenge.attempts + 1;
        const limitReached = nextAttempts >= challenge.maxAttempts;

        await tx.contactVerificationChallenge.updateMany({
          where: {
            id: challenge.id,
            status: "PENDING",
            attempts: challenge.attempts
          },
          data: {
            attempts: nextAttempts,
            status: limitReached ? "MAX_ATTEMPTS_EXCEEDED" : "PENDING"
          }
        });

        await recordAuditLog(tx, {
          actor: effectiveActor,
          targetStudentId: student.id,
          entityType: "ContactVerificationChallenge",
          entityId: challenge.id,
          action: limitReached ? "OTP_ATTEMPT_LIMIT_EXCEEDED" : "OTP_INVALID_ATTEMPT",
          fieldName: fieldConfig.fieldName,
          reason: limitReached
            ? "Maximum incorrect OTP attempts reached"
            : "Incorrect OTP submitted",
          metadata: {
            challengeId: challenge.id,
            purpose: fieldConfig.purpose,
            maskedTarget,
            attempts: nextAttempts,
            maxAttempts: challenge.maxAttempts
          },
          ipAddress: normalizedIp
        });

        return {
          outcome: limitReached ? "MAX_ATTEMPTS" : "INVALID_OTP",
          remainingAttempts: Math.max(0, challenge.maxAttempts - nextAttempts)
        };
      }

      // Single-use atomic claim: only one concurrent correct attempt may consume an accepted challenge
      const claimed = await tx.contactVerificationChallenge.updateMany({
        where: {
          id: challenge.id,
          userId: effectiveActor.id,
          purpose: fieldConfig.purpose,
          target: normalizedTarget,
          status: "PENDING",
          OR: [{ providerAcceptedAt: { not: null } }, { deliveredAt: { not: null } }],
          expiresAt: { gt: now },
          attempts: { lt: challenge.maxAttempts }
        },
        data: {
          status: "CONSUMED",
          attempts: challenge.attempts + 1,
          verifiedAt: now,
          consumedAt: now
        }
      });

      if (claimed.count === 0) {
        return { outcome: "ALREADY_USED" };
      }

      await tx.profileFieldStatus.upsert({
        where: {
          studentId_fieldName: {
            studentId: student.id,
            fieldName: fieldConfig.fieldName
          }
        },
        update: {
          isVerified: true,
          verificationSource: fieldConfig.verificationSource,
          verifiedAt: now,
          verifiedById: effectiveActor.id
        },
        create: {
          studentId: student.id,
          fieldName: fieldConfig.fieldName,
          isVerified: true,
          isLocked: false,
          verificationSource: fieldConfig.verificationSource,
          allowChangeRequest: false,
          verifiedAt: now,
          verifiedById: effectiveActor.id
        }
      });

      await recordAuditLog(tx, {
        actor: effectiveActor,
        targetStudentId: student.id,
        entityType: "ContactVerificationChallenge",
        entityId: challenge.id,
        action: "CONTACT_VERIFIED",
        fieldName: fieldConfig.fieldName,
        newValue: maskedTarget,
        metadata: {
          challengeId: challenge.id,
          purpose: fieldConfig.purpose,
          channel: fieldConfig.channel,
          maskedTarget,
          verificationSource: fieldConfig.verificationSource
        },
        ipAddress: normalizedIp
      });

      return { outcome: "VERIFIED", challengeId: challenge.id };
    });

    if (
      result.outcome === "NOT_FOUND" ||
      result.outcome === "NOT_ACTIVE" ||
      result.outcome === "NOT_DELIVERED" ||
      result.outcome === "NOT_ACCEPTED"
    ) {
      throw ApiError.badRequest(
        "No active verification request found. Request a new code.",
        null,
        "OTP_NOT_FOUND"
      );
    }

    if (result.outcome === "TARGET_MISMATCH") {
      throw ApiError.badRequest(
        "Contact value changed after verification code was issued. Request a new code.",
        null,
        "OTP_VALUE_MISMATCH"
      );
    }

    if (result.outcome === "ALREADY_USED") {
      throw ApiError.conflict(
        "Verification code has already been used. Request a new code if needed.",
        "OTP_ALREADY_USED"
      );
    }

    if (result.outcome === "EXPIRED") {
      throw ApiError.badRequest(
        "Verification code has expired. Request a new code.",
        null,
        "OTP_EXPIRED"
      );
    }

    if (result.outcome === "MAX_ATTEMPTS") {
      throw ApiError.tooManyRequests(
        "Maximum verification attempts reached for this code. Request a new code.",
        null,
        "OTP_MAX_ATTEMPTS_EXCEEDED"
      );
    }

    if (result.outcome === "INVALID_OTP") {
      throw ApiError.badRequest(
        "Invalid verification code",
        { remainingAttempts: result.remainingAttempts },
        "INVALID_OTP"
      );
    }

    return {
      studentId: student.id,
      fieldName: fieldConfig.fieldName,
      challengeId: result.challengeId
    };
  }

  /**
   * Returns sanitized contact verification status and OTP cooldown/attempt metadata (no plaintext OTP or hash).
   */
  async function getContactVerificationStatus(actorOrStudentId, { fieldName } = {}) {
    const { student, effectiveActor } = await loadVerifiedStudentContext(actorOrStudentId);
    const fieldsToInspect = fieldName ? [getContactConfigOrThrow(fieldName)] : Object.values(CONTACT_FIELD_CONFIG);
    const now = new Date();

    const results = {};
    for (const config of fieldsToInspect) {
      await prisma.contactVerificationChallenge.updateMany({
        where: {
          userId: effectiveActor.id,
          purpose: config.purpose,
          status: "PENDING",
          expiresAt: { lte: now }
        },
        data: { status: "EXPIRED" }
      });

      const latest = await prisma.contactVerificationChallenge.findFirst({
        where: {
          userId: effectiveActor.id,
          purpose: config.purpose
        },
        orderBy: { createdAt: "desc" }
      });

      const fieldStatus = student.fieldStatuses?.find((s) => s.fieldName === config.fieldName);
      const rawTarget = config.extractTarget(student);
      const normalizedTarget = normalizeOtpTarget(config.purpose, rawTarget);
      const userSendPeek = await effectiveRateLimiter.peek(prisma, {
        scope: "otp_send_user",
        identifier: `${effectiveActor.id}:${config.purpose}`,
        now
      });
      const targetSendPeek = normalizedTarget
        ? await effectiveRateLimiter.peek(prisma, {
            scope: "otp_send_target",
            identifier: `${config.purpose}:${normalizedTarget}`,
            now
          })
        : { count: 0 };

      const provider = config.channel === "EMAIL" ? emailProvider : smsProvider;
      const providerAvailable =
        Boolean(provider) && (!provider.isMock() || isMockDeliveryPermitted());

      const activeChallenge =
        latest &&
        latest.status === "PENDING" &&
        Boolean(latest.providerAcceptedAt || latest.deliveredAt) &&
        latest.target === normalizedTarget &&
        new Date(latest.expiresAt) > now
          ? latest
          : null;

      const latestDelivered = await prisma.contactVerificationChallenge.findFirst({
        where: {
          userId: effectiveActor.id,
          purpose: config.purpose,
          target: normalizedTarget || "__NONE__",
          status: { not: "DELIVERY_FAILED" },
          lastSentAt: { not: null }
        },
        orderBy: { createdAt: "desc" }
      });

      let resendAvailableAt = null;
      if (latestDelivered?.lastSentAt) {
        const availableAt = new Date(
          new Date(latestDelivered.lastSentAt).getTime() + otpResendCooldownSeconds * 1000
        );
        if (availableAt > now) {
          resendAvailableAt = availableAt;
        }
      }

      results[config.fieldName] = {
        fieldName: config.fieldName,
        channel: config.channel,
        maskedTarget: normalizedTarget ? maskContactTarget(config.purpose, normalizedTarget) : null,
        isVerified: Boolean(fieldStatus?.isVerified),
        isLocked: Boolean(fieldStatus?.isLocked),
        verificationSource: fieldStatus?.verificationSource ?? "NONE",
        providerConfigured: provider ? provider.getProviderName() : "DISABLED",
        providerAvailable,
        canRequestOtp: providerAvailable && Boolean(normalizedTarget) && !fieldStatus?.isLocked,
        resendsRemaining: Math.max(
          0,
          otpMaxResends - Math.max(userSendPeek.count, targetSendPeek.count)
        ),
        resendAvailableAt,
        activeChallenge: sanitizeChallengeSummary(
          activeChallenge,
          config,
          now,
          otpResendCooldownSeconds
        )
      };
    }

    return fieldName ? results[fieldName] : { fields: results };
  }

  /**
   * Revokes any pending OTP challenges inside an existing transaction when a student changes phone/personalEmail.
   */
  async function revokePendingChallengesForField(tx, { userId, fieldName, reason = "TARGET_CONTACT_CHANGED" }) {
    const config = getContactConfigOrThrow(fieldName);
    return tx.contactVerificationChallenge.updateMany({
      where: {
        userId,
        purpose: config.purpose,
        status: "PENDING"
      },
      data: {
        status: "REVOKED",
        revokedReason: reason
      }
    });
  }

  /**
   * Bounded, concurrency-safe cleanup for expired OtpRateLimitBucket records and
   * retention-expired non-pending ContactVerificationChallenge rows.
   *
   * - Never deletes active rate-limit buckets ("expiresAt" > now).
   * - Never deletes PENDING challenges or challenges within the retention window.
   * - Never deletes AuditLog rows.
   * - Intended for scheduled jobs / Render Cron Jobs (not an uncontrolled background loop).
   */
  async function cleanupExpiredVerificationRecords({
    now = new Date(),
    batchSize = otpCleanupBatchSize,
    challengeRetentionHours = otpChallengeRetentionHours,
    includeChallenges = true
  } = {}) {
    if (
      !Number.isInteger(batchSize) ||
      batchSize < 1 ||
      batchSize > env.MAX_OTP_CLEANUP_BATCH_SIZE
    ) {
      throw new Error(
        `CONFIGURATION_ERROR: cleanup batchSize must be an integer between 1 and ${env.MAX_OTP_CLEANUP_BATCH_SIZE}`
      );
    }

    if (
      !Number.isInteger(challengeRetentionHours) ||
      challengeRetentionHours < 1 ||
      challengeRetentionHours > env.MAX_OTP_CHALLENGE_RETENTION_HOURS
    ) {
      throw new Error(
        `CONFIGURATION_ERROR: challengeRetentionHours must be an integer between 1 and ${env.MAX_OTP_CHALLENGE_RETENTION_HOURS}`
      );
    }

    const cutoffDate = now instanceof Date ? now : new Date(now);
    if (Number.isNaN(cutoffDate.getTime())) {
      throw new Error("CONFIGURATION_ERROR: Invalid cleanup reference timestamp");
    }

    const retentionCutoff = new Date(
      cutoffDate.getTime() - challengeRetentionHours * 60 * 60 * 1000
    );

    if (typeof prisma.$transaction !== "function" || typeof prisma.$queryRaw !== "function") {
      throw new Error(
        "PostgreSQL Prisma client with $transaction and $queryRaw is required for safe cleanup"
      );
    }

    return prisma.$transaction(async (tx) => {
      const deletedBuckets = await tx.$queryRaw`
        WITH doomed AS (
          SELECT "key"
          FROM "OtpRateLimitBucket"
          WHERE "expiresAt" <= (${cutoffDate}::timestamptz AT TIME ZONE 'UTC')
          ORDER BY "expiresAt" ASC
          LIMIT ${batchSize}
          FOR UPDATE SKIP LOCKED
        )
        DELETE FROM "OtpRateLimitBucket" b
        USING doomed
        WHERE b."key" = doomed."key"
          AND b."expiresAt" <= (${cutoffDate}::timestamptz AT TIME ZONE 'UTC')
        RETURNING b."key";
      `;

      let deletedChallenges = [];
      if (includeChallenges) {
        deletedChallenges = await tx.$queryRaw`
          WITH doomed AS (
            SELECT "id"
            FROM "ContactVerificationChallenge"
            WHERE "status" <> 'PENDING'::"OtpChallengeStatus"
              AND "expiresAt" <= (${retentionCutoff}::timestamptz AT TIME ZONE 'UTC')
              AND "updatedAt" <= (${retentionCutoff}::timestamptz AT TIME ZONE 'UTC')
            ORDER BY "expiresAt" ASC
            LIMIT ${batchSize}
            FOR UPDATE SKIP LOCKED
          )
          DELETE FROM "ContactVerificationChallenge" c
          USING doomed
          WHERE c."id" = doomed."id"
            AND c."status" <> 'PENDING'::"OtpChallengeStatus"
            AND c."expiresAt" <= (${retentionCutoff}::timestamptz AT TIME ZONE 'UTC')
            AND c."updatedAt" <= (${retentionCutoff}::timestamptz AT TIME ZONE 'UTC')
          RETURNING c."id";
        `;
      }

      const remainingExpiredBucket = tx.otpRateLimitBucket?.findFirst
        ? await tx.otpRateLimitBucket.findFirst({
            where: { expiresAt: { lte: cutoffDate } },
            select: { key: true }
          })
        : null;

      const remainingExpiredChallenge =
        includeChallenges && tx.contactVerificationChallenge?.findFirst
          ? await tx.contactVerificationChallenge.findFirst({
              where: {
                status: { not: "PENDING" },
                expiresAt: { lte: retentionCutoff },
                updatedAt: { lte: retentionCutoff }
              },
              select: { id: true }
            })
          : null;

      return {
        deletedRateLimitBuckets: deletedBuckets.length,
        deletedExpiredChallenges: deletedChallenges.length,
        hasMoreRateLimitBuckets: Boolean(remainingExpiredBucket),
        hasMoreChallenges: Boolean(remainingExpiredChallenge),
        batchSize,
        challengeRetentionHours,
        cutoffAt: cutoffDate.toISOString(),
        retentionCutoffAt: retentionCutoff.toISOString()
      };
    });
  }

  return {
    issueContactOtp,
    confirmContactOtp,
    getContactVerificationStatus,
    revokePendingChallengesForField,
    cleanupExpiredVerificationRecords
  };
}

const defaultContactVerificationService = createContactVerificationService();

module.exports = {
  createContactVerificationService,
  createPostgresRateLimiter,
  sanitizeChallengeSummary,
  ...defaultContactVerificationService
};
