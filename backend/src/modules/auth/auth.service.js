const defaultPrisma = require("../../config/prisma");
const env = require("../../config/env");
const ApiError = require("../../utils/ApiError");
const { signAccessToken } = require("../../utils/jwt");
const { hashPassword, comparePassword } = require("../../utils/password");
const { generateNumericOtp, hashOtp, verifyOtpHash } = require("../../utils/otp");
const {
  createConfiguredEmailDeliveryProvider
} = require("../../providers/notifications/email-delivery.provider");
const {
  createPostgresRateLimiter
} = require("../contact-verification/contact-verification.service");
const { normalizeClientIp } = require("../contact-verification/contact-verification.constants");
const {
  PROFILE_FIELD_POLICIES,
  STUDENT_PROFILE_INCLUDE,
  formatStudentProfile,
  parseStrictDateOfBirth
} = require("../students/student.service");

function sanitizeUser(user) {
  const college = user.college || user.student?.college || null;
  const student = user.student
    ? {
        id: user.student.id,
        usn: user.student.usn,
        name: user.student.name,
        branch: user.student.branch,
        department: user.student.department,
        batch: user.student.batch,
        cgpa: user.student.cgpa,
        phoneNumber: user.student.phoneNumber,
        profileImageUrl: user.student.profileImageUrl
      }
    : null;

  return {
    id: user.id,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    collegeId: user.collegeId ?? user.student?.collegeId ?? null,
    college,
    studentId: user.student?.id ?? null,
    student,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt
  };
}

/**
 * Authenticates either STUDENT, FPC, or ADMIN using primary email (User.email).
 */
async function login({ email, password }, prisma = defaultPrisma) {
  const normalizedEmail = email.trim().toLowerCase();

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    include: {
      college: true,
      student: {
        include: {
          college: true,
          fieldStatuses: true
        }
      }
    }
  });

  if (!user) {
    throw ApiError.unauthorized("Invalid email or password", "INVALID_CREDENTIALS");
  }

  const storedHash = user.passwordHash || user.password;
  const passwordMatches = await comparePassword(password, storedHash);
  if (!passwordMatches) {
    throw ApiError.unauthorized("Invalid email or password", "INVALID_CREDENTIALS");
  }

  if (!user.isActive) {
    throw ApiError.forbidden("Account is deactivated", "ACCOUNT_INACTIVE");
  }

  const sanitized = sanitizeUser(user);
  const accessToken = signAccessToken({
    id: sanitized.id,
    role: sanitized.role,
    collegeId: sanitized.collegeId,
    studentId: sanitized.studentId
  });

  return {
    accessToken,
    user: sanitized
  };
}

/**
 * Returns the authenticated user's account context.
 */
async function getCurrentUser(userId, prisma = defaultPrisma) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      college: true,
      student: {
        include: {
          college: true
        }
      }
    }
  });

  if (!user) {
    throw ApiError.notFound("User account not found", "USER_NOT_FOUND");
  }

  return sanitizeUser(user);
}

/**
 * Updates the authenticated user's password after verifying their current password.
 */
async function changePassword(userId, { currentPassword, newPassword }, prisma = defaultPrisma) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      password: true,
      passwordHash: true,
      isActive: true
    }
  });

  if (!user) {
    throw ApiError.notFound("User account not found", "USER_NOT_FOUND");
  }

  if (!user.isActive) {
    throw ApiError.forbidden("Account is deactivated", "ACCOUNT_INACTIVE");
  }

  const storedHash = user.passwordHash || user.password;
  const matches = await comparePassword(currentPassword, storedHash);
  if (!matches) {
    throw ApiError.unauthorized("Current password is incorrect", "INVALID_CURRENT_PASSWORD");
  }

  if (currentPassword === newPassword) {
    throw ApiError.badRequest(
      "New password must be different from the current password",
      null,
      "SAME_PASSWORD"
    );
  }

  const nextHash = await hashPassword(newPassword);
  await prisma.user.update({
    where: { id: userId },
    data: {
      password: nextHash,
      passwordHash: nextHash
    }
  });

  return { passwordUpdated: true };
}

async function registerStudent(data, prisma = defaultPrisma) {
  let targetCollegeId = data.collegeId;
  if (targetCollegeId) {
    const college = await prisma.college.findUnique({ where: { id: targetCollegeId } });
    if (!college) {
      throw ApiError.notFound("College not found", "COLLEGE_NOT_FOUND");
    }
  } else {
    let defaultCollege = await prisma.college.findUnique({ where: { code: "CITB_0" } });
    if (!defaultCollege) {
      defaultCollege = (await prisma.college.findUnique({ where: { code: "CMRIT" } })) ||
                       (await prisma.college.findFirst());
    }
    if (!defaultCollege) {
      throw ApiError.badRequest("Default college CITB_0 not configured", null, "DEFAULT_COLLEGE_NOT_FOUND");
    }
    targetCollegeId = defaultCollege.id;
  }

  const existingUser = await prisma.user.findUnique({ where: { email: data.email } });
  if (existingUser) {
    throw ApiError.conflict("An account with this email already exists", "EMAIL_ALREADY_EXISTS");
  }
  const existingStudent = await prisma.student.findUnique({ where: { usn: data.usn } });
  if (existingStudent) {
    throw ApiError.conflict("A student with this USN already exists", "USN_ALREADY_EXISTS");
  }

  const passwordHash = await hashPassword(data.password);
  const parsedDob = data.dateOfBirth
    ? parseStrictDateOfBirth(data.dateOfBirth).dbDate
    : null;

  try {
    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: data.email,
          password: passwordHash,
          passwordHash,
          role: "STUDENT",
          isActive: true,
          collegeId: targetCollegeId
        }
      });

      const student = await tx.student.create({
        data: {
          userId: user.id,
          usn: data.usn,
          name: data.name,
          branch: data.branch,
          department: data.department || data.branch || "ISE",
          batch: null,
          cgpa: null,
          collegeId: targetCollegeId,
          dateOfBirth: parsedDob,
          gender: data.gender ?? null,
          phoneNumber: data.phoneNumber ?? null,
          admissionYear: data.admissionYear ?? null,
          currentSemester: data.currentSemester ?? null,
          identityVerified: false
        }
      });

      if (PROFILE_FIELD_POLICIES) {
        await tx.profileFieldStatus.createMany({
          data: Object.entries(PROFILE_FIELD_POLICIES).map(([fieldName, policy]) => ({
            studentId: student.id,
            fieldName,
            isVerified: policy.defaultStatus.isVerified,
            isLocked: policy.defaultStatus.isLocked,
            verificationSource: policy.defaultStatus.verificationSource,
            allowChangeRequest: policy.defaultStatus.allowChangeRequest
          }))
        });
      }

      const fullStudent = await tx.student.findUnique({
        where: { id: student.id },
        include: STUDENT_PROFILE_INCLUDE
      });

      return { user, student: fullStudent };
    });

    const accessToken = signAccessToken({
      id: created.user.id,
      email: created.user.email,
      role: "STUDENT",
      collegeId: targetCollegeId,
      studentId: created.student.id
    });

    return {
      user: {
        id: created.user.id,
        email: created.user.email,
        role: "STUDENT",
        collegeId: targetCollegeId,
        studentId: created.student.id,
        isActive: true
      },
      student: formatStudentProfile(created.student),
      accessToken
    };
  } catch (err) {
    if (err?.code === "P2002") {
      const target = Array.isArray(err.meta?.target) ? err.meta.target.join(", ") : "field";
      if (target.toLowerCase().includes("email")) {
        throw ApiError.conflict("An account with this email already exists", "EMAIL_ALREADY_EXISTS");
      }
      if (target.toLowerCase().includes("usn")) {
        throw ApiError.conflict("A student with this USN already exists", "USN_ALREADY_EXISTS");
      }
      throw ApiError.conflict(`Duplicate value violates unique constraint (${target})`, "DUPLICATE_ENTRY");
    }
    throw err;
  }
}

const PASSWORD_RESET_PURPOSE = "PASSWORD_RESET";
const GENERIC_PASSWORD_RESET_RESPONSE = Object.freeze({
  requested: true,
  message: "If an account with that email exists, a password reset code has been sent."
});

function resolvePasswordResetEmailProvider(explicitProvider, { nodeEnv, isProduction } = {}) {
  const provider =
    explicitProvider !== undefined ? explicitProvider : createConfiguredEmailDeliveryProvider();

  if (!provider) {
    throw ApiError.serviceUnavailable(
      "Email OTP delivery provider is not configured in this environment",
      "OTP_DELIVERY_PROVIDER_DISABLED"
    );
  }

  const effectiveNodeEnv =
    nodeEnv !== undefined
      ? nodeEnv
      : isProduction === true
        ? "production"
        : process.env.NODE_ENV !== undefined
          ? process.env.NODE_ENV
          : env.nodeEnv;
  const mockAllowed =
    isProduction !== true && env.isMockEnvironmentAllowed(effectiveNodeEnv);

  if (provider.isMock() && !mockAllowed) {
    const normalizedEnv = env.normalizeNodeEnv(effectiveNodeEnv);
    const code =
      normalizedEnv === "production" || isProduction === true
        ? "MOCK_DELIVERY_FORBIDDEN_IN_PRODUCTION"
        : "MOCK_DELIVERY_FORBIDDEN_IN_ENVIRONMENT";
    throw ApiError.serviceUnavailable(
      "Mock Email OTP delivery provider is permitted only when NODE_ENV is development or test",
      code
    );
  }

  return provider;
}

/**
 * Initiates a password reset OTP challenge for STUDENT, FPC, or ADMIN accounts.
 * Always returns a generic success response for missing or inactive accounts.
 */
async function requestPasswordReset({ email, ip } = {}, deps = {}) {
  const {
    prisma = defaultPrisma,
    emailProvider,
    rateLimiter,
    nodeEnv,
    isProduction,
    otpHashSecret = env.otpHashSecret,
    otpExpirySeconds = env.authPasswordResetOtpExpirySeconds,
    maxAttempts = env.authPasswordResetMaxAttempts,
    ipRateLimitMax = env.authPasswordResetIpRateLimitMax,
    ipRateLimitWindowSeconds = env.authPasswordResetIpRateLimitWindowSeconds,
    emailRateLimitMax = env.authPasswordResetEmailRateLimitMax,
    emailRateLimitWindowSeconds = env.authPasswordResetEmailRateLimitWindowSeconds,
    now = new Date()
  } = deps;

  const normalizedEmail = String(email || "").trim().toLowerCase();
  const normalizedIp = normalizeClientIp(ip) || "unknown";
  const effectiveRateLimiter = rateLimiter || createPostgresRateLimiter(otpHashSecret);

  const ipLimit = await effectiveRateLimiter.consume(prisma, {
    scope: "pw_reset_ip",
    identifier: normalizedIp,
    windowSeconds: ipRateLimitWindowSeconds,
    now
  });
  if (ipLimit.count > ipRateLimitMax) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((new Date(ipLimit.expiresAt).getTime() - now.getTime()) / 1000)
    );
    throw ApiError.tooManyRequests(
      "Too many password reset requests from this network address. Please try again later.",
      { retryAfterSeconds },
      "RATE_LIMIT_EXCEEDED"
    );
  }

  const emailLimit = await effectiveRateLimiter.consume(prisma, {
    scope: "pw_reset_email",
    identifier: normalizedEmail,
    windowSeconds: emailRateLimitWindowSeconds,
    now
  });
  if (emailLimit.count > emailRateLimitMax) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((new Date(emailLimit.expiresAt).getTime() - now.getTime()) / 1000)
    );
    throw ApiError.tooManyRequests(
      "Too many password reset requests for this email. Please try again later.",
      { retryAfterSeconds },
      "RATE_LIMIT_EXCEEDED"
    );
  }

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: {
      id: true,
      email: true,
      role: true,
      isActive: true
    }
  });

  if (!user || !user.isActive) {
    return { ...GENERIC_PASSWORD_RESET_RESPONSE };
  }

  const provider = resolvePasswordResetEmailProvider(emailProvider, { nodeEnv, isProduction });
  const otp = generateNumericOtp();
  const otpHash = hashOtp({
    otp,
    userId: user.id,
    purpose: PASSWORD_RESET_PURPOSE,
    target: normalizedEmail,
    secret: otpHashSecret
  });
  const expiresAt = new Date(now.getTime() + otpExpirySeconds * 1000);

  const challenge = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`
      SELECT "id"
      FROM "User"
      WHERE "id" = ${user.id}
      FOR UPDATE
    `;

    await tx.passwordResetChallenge.updateMany({
      where: {
        userId: user.id,
        consumedAt: null,
        revokedAt: null
      },
      data: {
        revokedAt: now
      }
    });

    return tx.passwordResetChallenge.create({
      data: {
        userId: user.id,
        otpHash,
        expiresAt,
        maxAttempts
      }
    });
  });

  try {
    await provider.sendOtpEmail({
      to: user.email,
      otp,
      purposeLabel: "Password Reset",
      expiryMinutes: Math.max(1, Math.round(otpExpirySeconds / 60)),
      challengeId: challenge.id
    });
  } catch (err) {
    await prisma.passwordResetChallenge.updateMany({
      where: {
        id: challenge.id,
        consumedAt: null,
        revokedAt: null
      },
      data: {
        revokedAt: new Date()
      }
    });

    if (err instanceof ApiError) {
      throw err;
    }
    throw ApiError.serviceUnavailable(
      "Unable to deliver password reset code. Please try again later.",
      "EMAIL_DELIVERY_FAILED"
    );
  }

  return { ...GENERIC_PASSWORD_RESET_RESPONSE };
}

/**
 * Verifies a password reset OTP and atomically updates User.password and User.passwordHash.
 */
async function resetPassword({ email, otp, newPassword } = {}, deps = {}) {
  const {
    prisma = defaultPrisma,
    otpHashSecret = env.otpHashSecret,
    now = new Date()
  } = deps;

  const normalizedEmail = String(email || "").trim().toLowerCase();
  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: {
      id: true,
      email: true,
      role: true,
      isActive: true
    }
  });

  if (!user || !user.isActive) {
    throw ApiError.badRequest(
      "Invalid or expired password reset code",
      null,
      "INVALID_OR_EXPIRED_RESET_CODE"
    );
  }

  const nextPasswordHash = await hashPassword(newPassword);

  const txResult = await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw`
      SELECT "id", "otpHash", "expiresAt", "attempts", "maxAttempts"
      FROM "PasswordResetChallenge"
      WHERE "userId" = ${user.id}
        AND "consumedAt" IS NULL
        AND "revokedAt" IS NULL
      FOR UPDATE
    `;

    if (!rows || rows.length === 0) {
      return { ok: false, reason: "MISSING" };
    }

    const active = rows[0];
    if (new Date(active.expiresAt) <= now) {
      await tx.passwordResetChallenge.updateMany({
        where: {
          id: active.id,
          consumedAt: null,
          revokedAt: null
        },
        data: {
          revokedAt: now
        }
      });
      return { ok: false, reason: "EXPIRED" };
    }

    if (Number(active.attempts) >= Number(active.maxAttempts)) {
      await tx.passwordResetChallenge.updateMany({
        where: {
          id: active.id,
          consumedAt: null,
          revokedAt: null
        },
        data: {
          revokedAt: now
        }
      });
      return { ok: false, reason: "MAX_ATTEMPTS_EXCEEDED" };
    }

    const matches = verifyOtpHash({
      otp: String(otp || "").trim(),
      storedHash: active.otpHash,
      userId: user.id,
      purpose: PASSWORD_RESET_PURPOSE,
      target: normalizedEmail,
      secret: otpHashSecret
    });

    if (!matches) {
      const nextAttempts = Number(active.attempts) + 1;
      const reachedMax = nextAttempts >= Number(active.maxAttempts);
      await tx.passwordResetChallenge.updateMany({
        where: {
          id: active.id,
          consumedAt: null,
          revokedAt: null
        },
        data: {
          attempts: nextAttempts,
          ...(reachedMax ? { revokedAt: now } : {})
        }
      });
      return {
        ok: false,
        reason: reachedMax ? "MAX_ATTEMPTS_EXCEEDED" : "INVALID_OTP"
      };
    }

    const consumed = await tx.passwordResetChallenge.updateMany({
      where: {
        id: active.id,
        consumedAt: null,
        revokedAt: null
      },
      data: {
        consumedAt: now
      }
    });
    if (consumed.count !== 1) {
      return { ok: false, reason: "ALREADY_CONSUMED" };
    }

    await tx.user.update({
      where: { id: user.id },
      data: {
        password: nextPasswordHash,
        passwordHash: nextPasswordHash
      }
    });

    return { ok: true };
  });

  if (!txResult.ok) {
    if (txResult.reason === "MAX_ATTEMPTS_EXCEEDED") {
      throw ApiError.tooManyRequests(
        "Maximum OTP verification attempts exceeded. Please request a new password reset code.",
        null,
        "MAX_ATTEMPTS_EXCEEDED"
      );
    }
    if (txResult.reason === "ALREADY_CONSUMED") {
      throw ApiError.conflict(
        "Password reset code has already been used",
        "RESET_CODE_ALREADY_USED"
      );
    }
    throw ApiError.badRequest(
      "Invalid or expired password reset code",
      null,
      "INVALID_OR_EXPIRED_RESET_CODE"
    );
  }

  return { passwordReset: true };
}

module.exports = {
  login,
  getCurrentUser,
  changePassword,
  registerStudent,
  requestPasswordReset,
  resetPassword,
  sanitizeUser
};
