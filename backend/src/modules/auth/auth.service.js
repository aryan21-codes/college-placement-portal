const defaultPrisma = require("../../config/prisma");
const ApiError = require("../../utils/ApiError");
const { signAccessToken } = require("../../utils/jwt");
const { hashPassword, comparePassword } = require("../../utils/password");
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

module.exports = {
  login,
  getCurrentUser,
  changePassword,
  registerStudent,
  sanitizeUser
};
