/**
 * Writes an immutable audit log entry inside a Prisma transaction or client.
 * Never store secrets, plaintext OTPs, or OTP hashes in audit payloads.
 */
async function recordAuditLog(
  tx,
  {
    actor,
    targetStudentId = null,
    entityType,
    entityId,
    action,
    fieldName = null,
    oldValue = null,
    newValue = null,
    reason = null,
    metadata = null,
    ipAddress = null
  }
) {
  return tx.auditLog.create({
    data: {
      actorId: actor.id,
      actorRole: actor.role,
      targetStudentId,
      entityType,
      entityId,
      action,
      fieldName,
      oldValue: oldValue !== undefined && oldValue !== null ? String(oldValue) : null,
      newValue: newValue !== undefined && newValue !== null ? String(newValue) : null,
      reason,
      metadata: metadata ?? undefined,
      ipAddress
    }
  });
}

module.exports = {
  recordAuditLog
};
