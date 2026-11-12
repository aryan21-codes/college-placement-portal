const defaultPrisma = require("../../config/prisma");
const ApiError = require("../../utils/ApiError");
const { signAccessToken } = require("../../utils/jwt");
const { hashPassword, comparePassword } = require("../../utils/password");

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
        personalEmail: user.student.personalEmail,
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
 * Authenticates either STUDENT, FPC, or ADMIN using primary email or verified personal email.
 */
async function login({ email, password }, prisma = defaultPrisma) {
  const normalizedEmail = email.trim().toLowerCase();

  let matchedViaPersonalEmail = false;
  let user = await prisma.user.findUnique({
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
    const studentByPersonalEmail = await prisma.student.findUnique({
      where: { personalEmail: normalizedEmail },
      include: {
        college: true,
        fieldStatuses: true,
        user: {
          include: {
            college: true
          }
        }
      }
    });

    if (studentByPersonalEmail?.user) {
      matchedViaPersonalEmail = true;
      user = {
        ...studentByPersonalEmail.user,
        student: studentByPersonalEmail
      };
    }
  }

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

  if (matchedViaPersonalEmail) {
    const personalEmailStatus = user.student?.fieldStatuses?.find(
      (entry) => entry.fieldName === "PERSONAL_EMAIL"
    );
    if (!personalEmailStatus?.isVerified) {
      throw ApiError.forbidden(
        "Personal email must be verified before it can be used to login",
        "PERSONAL_EMAIL_UNVERIFIED"
      );
    }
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

module.exports = {
  login,
  getCurrentUser,
  changePassword,
  sanitizeUser
};
