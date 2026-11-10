const fs = require("fs");
const path = require("path");
const env = require("./config/env");
const prisma = require("./config/prisma");
const app = require("./app");

function ensureUploadDirectories() {
  for (const subdir of ["documents", "change-requests", "profile-photos"]) {
    fs.mkdirSync(path.join(env.uploadDir, subdir), { recursive: true });
  }
}

async function startServer() {
  ensureUploadDirectories();

  const server = app.listen(env.port, () => {
    console.log(`Server running on http://localhost:${env.port} (${env.nodeEnv})`);
  });

  const shutdown = async (signal) => {
    console.log(`\nReceived ${signal}. Gracefully shutting down...`);
    server.close(async () => {
      try {
        await prisma.$disconnect();
        process.exit(0);
      } catch (error) {
        console.error("Error disconnecting Prisma:", error);
        process.exit(1);
      }
    });
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));

  return server;
}

if (require.main === module) {
  startServer().catch((error) => {
    console.error("Failed to start server:", error);
    process.exit(1);
  });
}

module.exports = { startServer, ensureUploadDirectories };
