const defaultPrisma = require("../../config/prisma");
const ApiError = require("../../utils/ApiError");
const { assertCollegeAccess } = require("../../middleware/role.middleware");
const {
  PROFILE_FIELD_POLICIES,
  STUDENT_PROFILE_INCLUDE,
  resolveFieldStatus,
  recordAuditLog
} = require("../students/student.service");

const REQUEST_INCLUDE = {
  student: {
    select: {
      id: true,
      usn: true,
      name: true,
      branch: true,
      department: true,
      batch: true,
      collegeId: true,
      college: {
        select: {
          id: true,
          name: true,
          code: true
        }
      },
      user: {
        select: {
          id: true,
          email: true
        }
      }
    }
  },
  reviewedBy: {
    select: {
      id: true,
      email: true,
      role: true
    }
  }
};

/**
 * Student: Submit a profile change request for a locked/restricted field.
 */
async function createChangeRequest(
  studentId,
  payload,
  uploadedFile = null,
  prisma = defaultPrisma
) {
  if (!studentId) {
    throw ApiError.notFound("Student profile not linked to this account", "STUDENT_PROFILE_MISSING");
  }

  const student = await prisma.student.findUnique({
    where: { id: studentId },
    include: STUDENT_PROFILE_INCLUDE
  });

  if (!student) {
    throw ApiError.notFound("Student profile not found", "STUDENT_NOT_FOUND");
  }

  const { fieldName, requestedValue, reason } = payload;
  const policy = PROFILE_FIELD_POLICIES[fieldName];
  if (!policy) {
    throw ApiError.badRequest(`Unsupported field: ${fieldName}`, null, "INVALID_FIELD");
  }

  const fieldStatus = resolveFieldStatus(fieldName, student.fieldStatuses);

  if (fieldStatus.isLocked || !fieldStatus.allowChangeRequest) {
    if (fieldStatus.verificationSource === "MOCK_PROVIDER") {
      throw ApiError.forbidden(
        `${fieldStatus.label} is locked after demo identity verification (mock provider) and cannot be changed via a normal change request`,
        "IDENTITY_LOCKED_BY_VERIFICATION"
      );
    }

    if (fieldStatus.verificationSource === "EXTERNAL_SYNC") {
      throw ApiError.forbidden(
        `${fieldStatus.label} is synced with an external verification source, so manual change requests are disabled by policy`,
        "EXTERNAL_SYNC_LOCKED"
      );
    }

    throw ApiError.forbidden(
      `Change requests are not permitted for locked field ${fieldStatus.label}`,
      "FIELD_LOCKED"
    );
  }

  if (policy.requiresSupportingDocument && !uploadedFile) {
    throw ApiError.badRequest(
      `Supporting document is required for ${fieldStatus.label} change requests`,
      null,
      "SUPPORTING_DOCUMENT_REQUIRED"
    );
  }

  const { normalized: normalizedRequestedValue } = policy.parseAndValidateValue(requestedValue);
  const oldValue = policy.extractValue(student, student.user);

  if (oldValue !== null && normalizedRequestedValue === oldValue) {
    throw ApiError.badRequest(
      "Requested value must differ from the current profile value",
      null,
      "NO_CHANGE_REQUESTED"
    );
  }

  const existingPending = await prisma.profileChangeRequest.findFirst({
    where: {
      studentId,
      fieldName,
      status: "PENDING"
    },
    select: { id: true }
  });

  if (existingPending) {
    throw ApiError.conflict(
      `A pending change request already exists for ${fieldStatus.label}`,
      "DUPLICATE_PENDING_REQUEST"
    );
  }

  try {
    return await prisma.profileChangeRequest.create({
      data: {
        studentId,
        fieldName,
        oldValue,
        requestedValue: normalizedRequestedValue,
        reason,
        supportingDocumentName: uploadedFile?.originalname ?? null,
        supportingDocumentKey: uploadedFile?.storageKey ?? null,
        supportingDocumentUrl: uploadedFile?.publicUrl ?? null,
        supportingDocumentMimeType: uploadedFile?.mimetype ?? null,
        supportingDocumentSizeBytes: uploadedFile?.size ?? null,
        status: "PENDING"
      },
      include: REQUEST_INCLUDE
    });
  } catch (error) {
    if (error?.code === "P2002") {
      throw ApiError.conflict(
        `A pending change request already exists for ${fieldStatus.label}`,
        "DUPLICATE_PENDING_REQUEST"
      );
    }
    throw error;
  }
}

/**
 * Student: List own profile change requests.
 */
async function listOwnChangeRequests(studentId, query, prisma = defaultPrisma) {
  if (!studentId) {
    throw ApiError.notFound("Student profile not linked to this account", "STUDENT_PROFILE_MISSING");
  }

  const { status, fieldName, page = 1, limit = 20 } = query;
  const where = { studentId };

  if (status) {
    where.status = status;
  }
  if (fieldName) {
    where.fieldName = fieldName;
  }

  const skip = (page - 1) * limit;

  const [items, total] = await Promise.all([
    prisma.profileChangeRequest.findMany({
      where,
      include: REQUEST_INCLUDE,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit
    }),
    prisma.profileChangeRequest.count({ where })
  ]);

  return {
    items,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1
    }
  };
}

/**
 * FPC / Admin: List change requests scoped to FPC's college.
 */
async function listChangeRequestsForReviewer(actor, query, prisma = defaultPrisma) {
  const { status, fieldName, studentId, page = 1, limit = 20 } = query;
  const where = {};

  if (actor.role === "FPC") {
    where.student = { collegeId: actor.collegeId };
  }
  if (status) {
    where.status = status;
  }
  if (fieldName) {
    where.fieldName = fieldName;
  }
  if (studentId) {
    where.studentId = studentId;
  }

  const skip = (page - 1) * limit;

  const [items, total] = await Promise.all([
    prisma.profileChangeRequest.findMany({
      where,
      include: REQUEST_INCLUDE,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit
    }),
    prisma.profileChangeRequest.count({ where })
  ]);

  return {
    items,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1
    }
  };
}

/**
 * Student (own) or FPC (same college) / Admin: Get single change request details.
 */
async function getChangeRequestById(actor, requestId, prisma = defaultPrisma) {
  const request = await prisma.profileChangeRequest.findUnique({
    where: { id: requestId },
    include: REQUEST_INCLUDE
  });

  if (!request) {
    throw ApiError.notFound("Profile change request not found", "CHANGE_REQUEST_NOT_FOUND");
  }

  if (actor.role === "STUDENT") {
    if (request.studentId !== actor.studentId) {
      throw ApiError.forbidden("You can only view your own change requests", "FORBIDDEN");
    }
    return request;
  }

  assertCollegeAccess(actor, request.student.collegeId);
  return request;
}

/**
 * FPC / Admin: Atomically approve or reject a profile change request inside a single DB transaction.
 * Approval updates the student profile, field verification metadata, and audit log atomically.
 * Rejection preserves existing profile values and records the review decision in the audit log.
 */
async function reviewChangeRequest(
  actor,
  requestId,
  { status, reviewRemarks },
  ipAddress = null,
  prisma = defaultPrisma
) {
  const now = new Date();

  return prisma.$transaction(async (tx) => {
    if (typeof tx.$queryRaw === "function") {
      const scopeRows = await tx.$queryRaw`
        SELECT "studentId"
        FROM "ProfileChangeRequest"
        WHERE "id" = ${requestId}
      `;
      if (scopeRows.length > 0) {
        // Global lock hierarchy: lock parent Student row before child ProfileChangeRequest row.
        await tx.$queryRaw`
          SELECT "id"
          FROM "Student"
          WHERE "id" = ${scopeRows[0].studentId}
          FOR UPDATE
        `;
        await tx.$queryRaw`
          SELECT "id"
          FROM "ProfileChangeRequest"
          WHERE "id" = ${requestId}
          FOR UPDATE
        `;
      }
    }

    const existing = await tx.profileChangeRequest.findUnique({
      where: { id: requestId },
      include: {
        student: {
          include: STUDENT_PROFILE_INCLUDE
        }
      }
    });

    if (!existing) {
      throw ApiError.notFound("Profile change request not found", "CHANGE_REQUEST_NOT_FOUND");
    }

    assertCollegeAccess(actor, existing.student.collegeId);

    // Atomic conditional update prevents race conditions between concurrent reviewers.
    const claimed = await tx.profileChangeRequest.updateMany({
      where: {
        id: requestId,
        status: "PENDING"
      },
      data: {
        status,
        reviewedById: actor.id,
        reviewRemarks: reviewRemarks ?? null,
        reviewedAt: now
      }
    });

    if (claimed.count === 0) {
      throw ApiError.conflict(
        "Change request has already been reviewed",
        "REQUEST_ALREADY_REVIEWED"
      );
    }

    if (status === "APPROVED") {
      const policy = PROFILE_FIELD_POLICIES[existing.fieldName];
      if (!policy) {
        throw ApiError.badRequest(
          `Unsupported profile field: ${existing.fieldName}`,
          null,
          "INVALID_FIELD"
        );
      }

      const currentValue = policy.extractValue(existing.student, existing.student.user);
      if ((currentValue ?? null) !== (existing.oldValue ?? null)) {
        throw ApiError.conflict(
          `Cannot approve change request because ${policy.label} has changed since the request was submitted`,
          "STALE_CHANGE_REQUEST"
        );
      }

      const currentFieldStatus = resolveFieldStatus(
        existing.fieldName,
        existing.student.fieldStatuses
      );
      if (currentFieldStatus.isLocked || !currentFieldStatus.allowChangeRequest) {
        throw ApiError.conflict(
          `Cannot approve change request because ${policy.label} is locked by verification policy`,
          "FIELD_LOCKED_CONFLICT"
        );
      }

      const { studentData, userData } = policy.parseAndValidateValue(existing.requestedValue);

      if (userData.email) {
        const conflictingUser = await tx.user.findUnique({
          where: { email: userData.email },
          select: { id: true }
        });
        if (conflictingUser && conflictingUser.id !== existing.student.userId) {
          throw ApiError.conflict("Primary email is already in use", "EMAIL_IN_USE");
        }
        await tx.user.update({
          where: { id: existing.student.userId },
          data: userData
        });
      }

      if (Object.keys(studentData).length > 0) {
        await tx.student.update({
          where: { id: existing.studentId },
          data: studentData
        });
      }

      await tx.profileFieldStatus.upsert({
        where: {
          studentId_fieldName: {
            studentId: existing.studentId,
            fieldName: existing.fieldName
          }
        },
        update: {
          isVerified: true,
          isLocked: false,
          verificationSource: "FPC_VERIFIED",
          verifiedById: actor.id,
          verifiedAt: now
        },
        create: {
          studentId: existing.studentId,
          fieldName: existing.fieldName,
          isVerified: true,
          isLocked: false,
          verificationSource: "FPC_VERIFIED",
          allowChangeRequest: policy.defaultStatus.allowChangeRequest,
          verifiedById: actor.id,
          verifiedAt: now
        }
      });

      await recordAuditLog(tx, {
        actor,
        targetStudentId: existing.studentId,
        entityType: "ProfileChangeRequest",
        entityId: existing.id,
        action: "CHANGE_REQUEST_APPROVED",
        fieldName: existing.fieldName,
        oldValue: existing.oldValue,
        newValue: existing.requestedValue,
        reason: reviewRemarks || existing.reason,
        ipAddress
      });
    } else {
      await recordAuditLog(tx, {
        actor,
        targetStudentId: existing.studentId,
        entityType: "ProfileChangeRequest",
        entityId: existing.id,
        action: "CHANGE_REQUEST_REJECTED",
        fieldName: existing.fieldName,
        oldValue: existing.oldValue,
        newValue: existing.oldValue,
        reason: reviewRemarks,
        ipAddress
      });
    }

    return tx.profileChangeRequest.findUnique({
      where: { id: requestId },
      include: REQUEST_INCLUDE
    });
  });
}

module.exports = {
  REQUEST_INCLUDE,
  createChangeRequest,
  listOwnChangeRequests,
  listChangeRequestsForReviewer,
  getChangeRequestById,
  reviewChangeRequest
};
