const fs = require("fs");
const path = require("path");
const dotenv = require("dotenv");
const { PrismaClient } = require("@prisma/client");

const EXPECTED_SOURCE_HOST = "ep-tiny-field-a1fjnmch-pooler.ap-southeast-1.aws.neon.tech";
const EXPECTED_DEST_HOST = "ep-ancient-cloud-a1o0jzru-pooler.ap-southeast-1.aws.neon.tech";

const EXCLUDED_DRIVE_IDS = new Set([
  "rsf-drive-id",
  "flexio-drive-id",
  "bnp-drive-id",
  "bafb4d29-6276-4fc6-aee8-2fb1a97a5ee6"
]);

const EXCLUDED_COMPANY_IDS = new Set([
  "rsf-company-id",
  "flexio-company-id",
  "bnp-paribas-id",
  "cc0bb8cd-85fe-45c0-abf2-6289ebc8fc73",
  "84acac2f-35e1-4cf4-8b6b-00718eb26d24",
  "489d29e3-f924-4174-ab7c-0abc7aa9802b"
]);

const APPROVED_ATTACHMENT_ID = "2d268abd-ffe1-4230-b67d-c1a6925d51c9";
const EXISTING_INTEGRATION_DRIVE_IDS = [
  "6bde1d55-a6fc-4f2f-b283-fa1599869af3",
  "81021624-c924-4218-a607-d11e84c406df"
];

function parseArgs(argv) {
  const execute = argv.includes("--execute");
  return { execute, dryRun: !execute };
}

function normalizeValue(val) {
  if (val === null || val === undefined) return null;
  if (val instanceof Date) return val.toISOString();
  if (Buffer.isBuffer(val) || val instanceof Uint8Array) return Buffer.from(val);
  if (Array.isArray(val)) return val.map(normalizeValue);
  if (typeof val === "object") {
    const out = {};
    for (const k of Object.keys(val).sort()) {
      out[k] = normalizeValue(val[k]);
    }
    return out;
  }
  return val;
}

function valuesEqual(a, b) {
  const na = normalizeValue(a);
  const nb = normalizeValue(b);
  if (Buffer.isBuffer(na) || Buffer.isBuffer(nb)) {
    return Buffer.isBuffer(na) && Buffer.isBuffer(nb) && Buffer.compare(na, nb) === 0;
  }
  if (na === nb) return true;
  if (na === null || nb === null || typeof na !== typeof nb) return false;
  if (typeof na === "object") {
    return JSON.stringify(na) === JSON.stringify(nb);
  }
  return false;
}

function assertExistingMatches(label, srcRow, destRow) {
  const allKeys = new Set([...Object.keys(srcRow), ...Object.keys(destRow)]);
  for (const key of allKeys) {
    if (!valuesEqual(srcRow[key], destRow[key])) {
      throw new Error(
        `Existing ${label} (${srcRow.id}) differs on field "${key}". Aborting instead of skipping.`
      );
    }
  }
}

async function getSnapshotCounts(client) {
  const rows = await client.$queryRawUnsafe(`
    SELECT
      (SELECT COUNT(*)::int FROM "PlacementCycle") AS placement_cycle,
      (SELECT COUNT(*)::int FROM "Company") AS company,
      (SELECT COUNT(*)::int FROM "PlacementDrive") AS placement_drive,
      (SELECT COUNT(*)::int FROM "DriveAttachment") AS drive_attachment,
      (SELECT COUNT(*)::int FROM "StudentPlacementCycle") AS student_placement_cycle,
      (SELECT COUNT(*)::int FROM "Student") AS student,
      (SELECT COUNT(*)::int FROM "User") AS user_count,
      (SELECT COUNT(*)::int FROM "Application") AS application,
      (SELECT COUNT(*)::int FROM "Offer") AS offer;
  `);
  return rows[0];
}

async function main() {
  const { dryRun } = parseArgs(process.argv.slice(2));
  const backendDir = path.resolve(__dirname, "..");

  const srcEnv = dotenv.parse(fs.readFileSync(path.join(backendDir, ".env.placement-source"), "utf8"));
  const destEnv = dotenv.parse(fs.readFileSync(path.join(backendDir, ".env"), "utf8"));

  if (!srcEnv.PLACEMENT_SOURCE_DATABASE_URL || !destEnv.DATABASE_URL) {
    throw new Error("Missing source or destination database URL.");
  }

  const srcHost = new URL(srcEnv.PLACEMENT_SOURCE_DATABASE_URL).hostname;
  const destHost = new URL(destEnv.DATABASE_URL).hostname;

  if (srcHost !== EXPECTED_SOURCE_HOST) {
    throw new Error(`Unexpected source host: ${srcHost}`);
  }
  if (destHost !== EXPECTED_DEST_HOST) {
    throw new Error(`Unexpected destination host: ${destHost}`);
  }
  if (srcHost === destHost) {
    throw new Error("Source and destination hosts must not be identical.");
  }

  const src = new PrismaClient({ datasources: { db: { url: srcEnv.PLACEMENT_SOURCE_DATABASE_URL } } });
  const dest = new PrismaClient({ datasources: { db: { url: destEnv.DATABASE_URL } } });

  try {
    console.log(`Mode: ${dryRun ? "DRY-RUN (SELECT-only)" : "EXECUTE"}`);
    console.log(`Source host: ${srcHost}`);
    console.log(`Destination host: ${destHost}`);

    const srcCounts = await getSnapshotCounts(src);
    const destBeforeCounts = await getSnapshotCounts(dest);
    console.log("Source counts:", JSON.stringify(srcCounts));
    console.log("Destination counts (before):", JSON.stringify(destBeforeCounts));

    // Fetch approved manifest from source (SELECT-only)
    const cycles = await src.placementCycle.findMany({ orderBy: { startDate: "asc" } });
    const allDrives = await src.placementDrive.findMany({ orderBy: { createdAt: "asc" } });
    const drives = allDrives.filter((d) => !EXCLUDED_DRIVE_IDS.has(d.id));

    const driveCompanyIds = new Set(drives.map((d) => d.companyId));
    const allCompanies = await src.company.findMany({ orderBy: { name: "asc" } });
    const companies = allCompanies.filter(
      (c) => driveCompanyIds.has(c.id) && !EXCLUDED_COMPANY_IDS.has(c.id)
    );

    const attachments = await src.driveAttachment.findMany({
      where: { id: APPROVED_ATTACHMENT_ID }
    });

    // Manifest & exclusion assertions
    if (cycles.length !== 6) throw new Error(`Expected 6 cycles, got ${cycles.length}`);
    if (companies.length !== 20) throw new Error(`Expected 20 companies, got ${companies.length}`);
    if (drives.length !== 20) throw new Error(`Expected 20 drives, got ${drives.length}`);
    if (attachments.length !== 1) throw new Error(`Expected 1 attachment, got ${attachments.length}`);

    for (const d of drives) {
      if (EXCLUDED_DRIVE_IDS.has(d.id)) throw new Error(`Excluded drive leaked into manifest: ${d.id}`);
      if (!driveCompanyIds.has(d.companyId) || EXCLUDED_COMPANY_IDS.has(d.companyId)) {
        throw new Error(`Invalid company reference on drive ${d.id}: ${d.companyId}`);
      }
      if (d.cycleId && !cycles.some((c) => c.id === d.cycleId)) {
        throw new Error(`Missing cycle reference on drive ${d.id}: ${d.cycleId}`);
      }
    }

    const srcAtt = attachments[0];
    if (!drives.some((d) => d.id === srcAtt.driveId)) {
      throw new Error(`Attachment ${srcAtt.id} references unapproved drive ${srcAtt.driveId}`);
    }
    if (Buffer.from(srcAtt.fileData).length !== srcAtt.fileSize) {
      throw new Error(`Attachment byte length mismatch: ${Buffer.from(srcAtt.fileData).length} vs ${srcAtt.fileSize}`);
    }

    // Check destination conflicts and verify full field equality before skipping any existing ID
    const existingCycles = await dest.placementCycle.findMany({
      where: { OR: [{ id: { in: cycles.map((c) => c.id) } }, { slug: { in: cycles.map((c) => c.slug) } }] }
    });
    for (const ec of existingCycles) {
      const matchBySlug = cycles.find((c) => c.slug === ec.slug);
      if (matchBySlug && matchBySlug.id !== ec.id) {
        throw new Error(`Slug conflict on cycle ${ec.slug}: dest id ${ec.id} vs source id ${matchBySlug.id}`);
      }
      const matchById = cycles.find((c) => c.id === ec.id);
      if (matchById) assertExistingMatches("PlacementCycle", matchById, ec);
    }

    const existingCompanies = await dest.company.findMany({
      where: { id: { in: companies.map((c) => c.id) } }
    });
    for (const ec of existingCompanies) {
      const match = companies.find((c) => c.id === ec.id);
      if (match) assertExistingMatches("Company", match, ec);
    }

    const existingDrives = await dest.placementDrive.findMany({
      where: { id: { in: drives.map((d) => d.id) } }
    });
    for (const ed of existingDrives) {
      const match = drives.find((d) => d.id === ed.id);
      if (match) assertExistingMatches("PlacementDrive", match, ed);
    }

    const existingAttachments = await dest.driveAttachment.findMany({
      where: { id: { in: attachments.map((a) => a.id) } }
    });
    for (const ea of existingAttachments) {
      const match = attachments.find((a) => a.id === ea.id);
      if (match) assertExistingMatches("DriveAttachment", match, ea);
    }

    const existingCycleIds = new Set(existingCycles.map((c) => c.id));
    const existingCompanyIds = new Set(existingCompanies.map((c) => c.id));
    const existingDriveIds = new Set(existingDrives.map((d) => d.id));
    const existingAttachmentIds = new Set(existingAttachments.map((a) => a.id));

    const toInsert = {
      cycles: cycles.filter((c) => !existingCycleIds.has(c.id)),
      companies: companies.filter((c) => !existingCompanyIds.has(c.id)),
      drives: drives.filter((d) => !existingDriveIds.has(d.id)),
      attachments: attachments.filter((a) => !existingAttachmentIds.has(a.id))
    };

    console.log("Planned inserts:", JSON.stringify({
      cycles: toInsert.cycles.length,
      companies: toInsert.companies.length,
      drives: toInsert.drives.length,
      attachments: toInsert.attachments.length
    }));
    console.log("Cycle IDs to insert:", JSON.stringify(toInsert.cycles.map((c) => ({ id: c.id, slug: c.slug }))));
    console.log("Drive IDs to insert:", JSON.stringify(toInsert.drives.map((d) => ({ id: d.id, title: d.title }))));

    if (dryRun) {
      console.log("DRY-RUN COMPLETE: Zero writes performed.");
      return;
    }

    // Execute all writes AND all post-transfer verifications inside ONE atomic transaction
    const destAfterCounts = await dest.$transaction(async (tx) => {
      if (toInsert.cycles.length > 0) {
        await tx.placementCycle.createMany({ data: toInsert.cycles });
      }
      if (toInsert.companies.length > 0) {
        await tx.company.createMany({ data: toInsert.companies });
      }
      if (toInsert.drives.length > 0) {
        await tx.placementDrive.createMany({ data: toInsert.drives });
      }
      if (toInsert.attachments.length > 0) {
        await tx.driveAttachment.createMany({ data: toInsert.attachments });
      }

      const afterCounts = await getSnapshotCounts(tx);

      // Verify untouched existing integration drives
      const preservedExistingDrives = await tx.placementDrive.findMany({
        where: { id: { in: EXISTING_INTEGRATION_DRIVE_IDS } },
        select: { id: true, title: true, cycleId: true }
      });
      if (preservedExistingDrives.length !== 2 || preservedExistingDrives.some((d) => d.cycleId !== null)) {
        throw new Error("Existing integration drives were unexpectedly altered.");
      }

      // Verify Student, User, Application, StudentPlacementCycle, Offer counts are unchanged
      if (
        afterCounts.student !== destBeforeCounts.student ||
        afterCounts.user_count !== destBeforeCounts.user_count ||
        afterCounts.application !== destBeforeCounts.application ||
        afterCounts.student_placement_cycle !== destBeforeCounts.student_placement_cycle ||
        afterCounts.offer !== destBeforeCounts.offer
      ) {
        throw new Error("Unexpected change in Student/User/Application/Enrollment/Offer counts.");
      }

      // Verify all transferred IDs and relationships inside tx before commit
      const txCycles = await tx.placementCycle.findMany({
        where: { id: { in: cycles.map((c) => c.id) } },
        select: { id: true }
      });
      const txCompanies = await tx.company.findMany({
        where: { id: { in: companies.map((c) => c.id) } },
        select: { id: true }
      });
      const txDrives = await tx.placementDrive.findMany({
        where: { id: { in: drives.map((d) => d.id) } },
        select: { id: true, companyId: true, cycleId: true }
      });
      if (txCycles.length !== 6 || txCompanies.length !== 20 || txDrives.length !== 20) {
        throw new Error(`Transferred ID count mismatch inside tx: cycles=${txCycles.length}, companies=${txCompanies.length}, drives=${txDrives.length}`);
      }
      for (const td of txDrives) {
        const expected = drives.find((d) => d.id === td.id);
        if (!expected || td.companyId !== expected.companyId || td.cycleId !== expected.cycleId) {
          throw new Error(`Drive relationship mismatch inside tx for ${td.id}`);
        }
      }

      // Verify DriveAttachment BYTEA and metadata inside tx before commit
      const destAtt = await tx.driveAttachment.findUnique({
        where: { id: APPROVED_ATTACHMENT_ID }
      });
      if (!destAtt) {
        throw new Error("Transferred DriveAttachment missing inside tx.");
      }
      assertExistingMatches("DriveAttachment", srcAtt, destAtt);

      return afterCounts;
    });

    console.log("Destination counts (after):", JSON.stringify(destAfterCounts));
    console.log("TRANSFER_VERIFIED: true");
  } finally {
    await src.$disconnect();
    await dest.$disconnect();
  }
}

main().catch((err) => {
  console.error("Transfer aborted:", err.message);
  process.exit(1);
});
