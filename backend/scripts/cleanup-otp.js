#!/usr/bin/env node
/**
 * Scheduled maintenance script to clean up expired OTP rate-limit buckets and
 * retention-expired non-pending OTP challenge records.
 *
 * Configure as an external scheduled job (e.g., Render Cron Job), NOT on every HTTP request
 * or as an uncontrolled background loop during API server startup.
 */
const env = require("../src/config/env");
const prisma = require("../src/config/prisma");
const {
  cleanupExpiredVerificationRecords
} = require("../src/modules/contact-verification/contact-verification.service");

function sanitizeErrorMessage(err) {
  const raw = err?.message ? String(err.message) : "OTP cleanup failed";
  return raw.replace(/postgres(?:ql)?:\/\/[^\s"']+/gi, "[REDACTED_DATABASE_URL]");
}

async function runOtpCleanup({
  cleanupFn = cleanupExpiredVerificationRecords,
  prismaClient = prisma,
  batchSize = env.otpCleanupBatchSize,
  challengeRetentionHours = env.otpChallengeRetentionHours,
  stdout = console.log
} = {}) {
  const executedAt = new Date().toISOString();
  try {
    const summary = await cleanupFn({
      batchSize,
      challengeRetentionHours
    });

    const output = {
      event: "otp_cleanup_completed",
      executedAt,
      deletedRateLimitBuckets: summary.deletedRateLimitBuckets,
      deletedExpiredChallenges: summary.deletedExpiredChallenges,
      hasMoreRateLimitBuckets: summary.hasMoreRateLimitBuckets,
      hasMoreChallenges: summary.hasMoreChallenges,
      batchSize: summary.batchSize,
      challengeRetentionHours: summary.challengeRetentionHours
    };

    stdout(JSON.stringify(output));
    return output;
  } finally {
    await prismaClient.$disconnect();
  }
}

if (require.main === module) {
  runOtpCleanup().catch((err) => {
    console.error(
      JSON.stringify({
        event: "otp_cleanup_failed",
        executedAt: new Date().toISOString(),
        errorName: err?.name || "Error",
        errorMessage: sanitizeErrorMessage(err)
      })
    );
    process.exitCode = 1;
  });
}

module.exports = {
  runOtpCleanup,
  sanitizeErrorMessage
};
