const CONTACT_FIELD_CONFIG = Object.freeze({
  PHONE_NUMBER: Object.freeze({
    fieldName: "PHONE_NUMBER",
    label: "phone number",
    purpose: "PHONE_VERIFICATION",
    channel: "SMS",
    purposeLabel: "Phone Number Verification",
    verificationSource: "PHONE_OTP",
    extractTarget: (student) => student?.phoneNumber ?? null
  }),
  PERSONAL_EMAIL: Object.freeze({
    fieldName: "PERSONAL_EMAIL",
    label: "personal email",
    purpose: "PERSONAL_EMAIL_VERIFICATION",
    channel: "EMAIL",
    purposeLabel: "Personal Email Verification",
    verificationSource: "EMAIL_OTP",
    extractTarget: (student) => student?.personalEmail ?? null
  })
});

const SUPPORTED_CONTACT_FIELDS = Object.freeze(Object.keys(CONTACT_FIELD_CONFIG));

/**
 * Normalizes IPv4-mapped IPv6 addresses (e.g. ::ffff:127.0.0.1 -> 127.0.0.1) so
 * rate-limit buckets and audit entries represent the same client IP uniformly.
 */
function normalizeClientIp(ipAddress) {
  if (typeof ipAddress !== "string") {
    return null;
  }
  const trimmed = ipAddress.trim();
  if (!trimmed) {
    return null;
  }
  return trimmed.replace(/^::ffff:/i, "");
}

module.exports = {
  CONTACT_FIELD_CONFIG,
  SUPPORTED_CONTACT_FIELDS,
  normalizeClientIp
};
