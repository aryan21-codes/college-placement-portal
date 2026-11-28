const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

// Backwards-compatibility alias: allow referencing prisma.document for education documents
if (!prisma.document && prisma.educationDocument) {
  prisma.document = prisma.educationDocument;
}

if (!prisma.internship && prisma.workExperience) {
  prisma.internship = prisma.workExperience;
}

module.exports = prisma;