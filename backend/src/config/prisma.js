const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

// Backwards-compatibility alias: allow referencing prisma.document for education documents
if (!prisma.document && prisma.educationDocument) {
  prisma.document = prisma.educationDocument;
}

module.exports = prisma;