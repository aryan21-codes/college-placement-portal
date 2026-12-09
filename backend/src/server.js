const fs = require("fs");
const path = require("path");
const env = require("./config/env");
const prisma = require("./config/prisma");
const app = require("./app");

function ensureUploadDirectories() {
  try {
    for (const subdir of ["documents", "change-requests", "profile-photos"]) {
      fs.mkdirSync(path.join(env.uploadDir, subdir), { recursive: true });
    }
  } catch (error) {
    if (error && (error.code === "EACCES" || error.code === "EROFS")) {
      throw new Error(
        `Upload directory "${env.uploadDir}" is not writable (${error.code}). ` +
          `Mount a writable persistent disk at "${env.uploadDir}", or unset UPLOAD_DIR / set it to "./uploads" if running without a persistent disk.`
      );
    }
    throw error;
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
