const defaultPrisma = require("../../config/prisma");
const ApiError = require("../../utils/ApiError");
const { getSectionConfig } = require("./profile-sections.config");

function assertStudentContext(studentId) {
  if (!studentId) {
    throw ApiError.notFound("Student profile not linked to this account", "STUDENT_PROFILE_MISSING");
  }
}

/**
 * Lists all items belonging to the authenticated student for the given section.
 */
async function listItems(sectionKey, studentId, prisma = defaultPrisma) {
  assertStudentContext(studentId);
  const cfg = getSectionConfig(sectionKey);

  return prisma[cfg.model].findMany({
    where: { studentId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }]
  });
}

/**
 * Creates a new item for the authenticated student, enforcing case-insensitive uniqueness.
 */
async function createItem(sectionKey, studentId, payload, prisma = defaultPrisma) {
  assertStudentContext(studentId);
  const cfg = getSectionConfig(sectionKey);

  const normalizedName = payload[cfg.nameField];

  const existing = await prisma[cfg.model].findFirst({
    where: {
      studentId,
      [cfg.nameField]: {
        equals: normalizedName,
        mode: "insensitive"
      }
    },
    select: { id: true }
  });

  if (existing) {
    throw ApiError.conflict(cfg.duplicateMessage, cfg.duplicateCode);
  }

  const createData = {
    studentId,
    [cfg.nameField]: normalizedName
  };
  if (cfg.hasProficiency) {
    createData.proficiency = payload.proficiency;
  }

  try {
    return await prisma[cfg.model].create({
      data: createData
    });
  } catch (err) {
    if (err?.code === "P2002") {
      throw ApiError.conflict(cfg.duplicateMessage, cfg.duplicateCode);
    }
    if (err?.code === "P2003") {
      throw ApiError.notFound("Student profile not found", "STUDENT_NOT_FOUND");
    }
    throw err;
  }
}

/**
 * Updates an item belonging to the authenticated student.
 * Returns 404 if the item does not exist or belongs to a different student.
 */
async function updateItem(sectionKey, studentId, itemId, payload, prisma = defaultPrisma) {
  assertStudentContext(studentId);
  const cfg = getSectionConfig(sectionKey);

  const existing = await prisma[cfg.model].findUnique({
    where: { id: itemId }
  });

  if (!existing || existing.studentId !== studentId) {
    throw ApiError.notFound(`${cfg.entityLabel} not found`, cfg.notFoundCode);
  }

  const nextName = payload[cfg.nameField];
  if (nextName !== undefined) {
    const duplicate = await prisma[cfg.model].findFirst({
      where: {
        studentId,
        id: { not: itemId },
        [cfg.nameField]: {
          equals: nextName,
          mode: "insensitive"
        }
      },
      select: { id: true }
    });

    if (duplicate) {
      throw ApiError.conflict(cfg.duplicateMessage, cfg.duplicateCode);
    }
  }

  const updateData = {};
  if (nextName !== undefined) {
    updateData[cfg.nameField] = nextName;
  }
  if (cfg.hasProficiency && payload.proficiency !== undefined) {
    updateData.proficiency = payload.proficiency;
  }

  try {
    return await prisma[cfg.model].update({
      where: { id: itemId },
      data: updateData
    });
  } catch (err) {
    if (err?.code === "P2002") {
      throw ApiError.conflict(cfg.duplicateMessage, cfg.duplicateCode);
    }
    throw err;
  }
}

/**
 * Deletes an item belonging to the authenticated student.
 * Returns 404 if the item does not exist or belongs to a different student.
 */
async function deleteItem(sectionKey, studentId, itemId, prisma = defaultPrisma) {
  assertStudentContext(studentId);
  const cfg = getSectionConfig(sectionKey);

  const existing = await prisma[cfg.model].findUnique({
    where: { id: itemId },
    select: { id: true, studentId: true }
  });

  if (!existing || existing.studentId !== studentId) {
    throw ApiError.notFound(`${cfg.entityLabel} not found`, cfg.notFoundCode);
  }

  await prisma[cfg.model].delete({
    where: { id: itemId }
  });

  return { id: itemId };
}

module.exports = {
  listItems,
  createItem,
  updateItem,
  deleteItem
};
