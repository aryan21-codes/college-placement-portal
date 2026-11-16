const fs = require("fs");
const path = require("path");
const env = require("../config/env");
const ApiError = require("./ApiError");

/**
 * Ensures the base upload directory exists safely, is an actual directory, and returns canonical path.
 */
function getSafeBaseUploadDir(baseDir = env.uploadDir) {
  const resolvedBase = path.resolve(baseDir);
  if (!fs.existsSync(resolvedBase)) {
    fs.mkdirSync(resolvedBase, { recursive: true });
  }

  const baseLstat = fs.lstatSync(resolvedBase);
  if (!baseLstat.isDirectory()) {
    throw ApiError.badRequest("Upload root is not a directory", null, "INVALID_STORAGE_ROOT");
  }
  if (baseLstat.isSymbolicLink()) {
    throw ApiError.badRequest("Upload root cannot be a symbolic link", null, "SYMLINK_NOT_PERMITTED");
  }

  return fs.realpathSync(resolvedBase);
}

/**
 * Resolves and validates an absolute file path against the configured upload directory.
 * Strictly prevents path traversal and malicious access by rejecting:
 * - Missing or empty keys
 * - Traversal sequences (../, ..\)
 * - Absolute paths (Unix / and Windows drive C:\)
 * - UNC network paths (\\server\share)
 * - Null bytes (\0)
 * - Symlinks in any path component pointing inside or outside the upload directory
 * - Unexpected non-file targets (directories, sockets, devices) when mustBeFile is enabled
 * - Path escapes verified using canonical realpath containment checks
 *
 * @param {string} storageKey - Relative key within base upload directory (e.g., 'documents/file.pdf')
 * @param {string} [baseDir=env.uploadDir] - Base directory to resolve against
 * @param {Object} [options={}]
 * @param {boolean} [options.mustBeFile=false] - When true, target must be an existing regular file
 * @returns {string} Canonical absolute file path
 */
function resolveSafeUploadPath(storageKey, baseDir = env.uploadDir, options = {}) {
  const { mustBeFile = false } = options;

  if (!storageKey || typeof storageKey !== "string" || !storageKey.trim()) {
    throw ApiError.badRequest("Invalid storage key: must be a non-empty string", null, "INVALID_STORAGE_KEY");
  }

  // 1. Reject null bytes, traversal sequences, absolute paths, Windows drive letters, and UNC paths
  if (
    storageKey.includes("\0") ||
    storageKey.includes("..") ||
    path.isAbsolute(storageKey) ||
    /^[a-zA-Z]:[\\/]/.test(storageKey) ||
    /^\\\\/.test(storageKey)
  ) {
    throw ApiError.badRequest("Invalid storage key: path traversal sequence detected", null, "PATH_TRAVERSAL_DETECTED");
  }

  const realBase = getSafeBaseUploadDir(baseDir);

  // Normalize path separators to POSIX for segment-level inspection
  const normalizedKey = storageKey.replace(/\\/g, "/");
  const segments = normalizedKey.split("/").filter(Boolean);

  for (const seg of segments) {
    if (seg === "." || seg === ".." || seg.includes("\0")) {
      throw ApiError.badRequest("Invalid storage key: path traversal sequence detected", null, "PATH_TRAVERSAL_DETECTED");
    }
  }

  const resolvedTarget = path.resolve(realBase, storageKey);

  // 2. Lexical containment check using path.relative
  const relative = path.relative(realBase, resolvedTarget);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw ApiError.badRequest("Invalid storage key: path escapes base upload directory", null, "PATH_TRAVERSAL_DETECTED");
  }

  // 3. Inspect existing filesystem segments for symbolic links
  let current = realBase;
  for (const seg of segments) {
    current = path.join(current, seg);
    let lstat = null;
    try {
      lstat = fs.lstatSync(current);
    } catch (err) {
      if (err.code !== "ENOENT") throw err;
    }

    if (lstat && lstat.isSymbolicLink()) {
      try {
        const canonical = fs.realpathSync(current);
        const relCanonical = path.relative(realBase, canonical);
        if (relCanonical.startsWith("..") || path.isAbsolute(relCanonical)) {
          throw ApiError.badRequest("Symbolic link escapes upload directory", null, "PATH_TRAVERSAL_DETECTED");
        }
      } catch (err) {
        if (err instanceof ApiError) throw err;
      }
      throw ApiError.badRequest("Symbolic links are not permitted in storage paths", null, "SYMLINK_NOT_PERMITTED");
    }
  }

  // 4. If target exists, inspect with lstat to prevent following symlinks blindly
  let targetLstat = null;
  try {
    targetLstat = fs.lstatSync(resolvedTarget);
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }

  if (targetLstat) {
    if (targetLstat.isSymbolicLink()) {
      try {
        const canonical = fs.realpathSync(resolvedTarget);
        const relCanonical = path.relative(realBase, canonical);
        if (relCanonical.startsWith("..") || path.isAbsolute(relCanonical)) {
          throw ApiError.badRequest("Symbolic link escapes upload directory", null, "PATH_TRAVERSAL_DETECTED");
        }
      } catch (err) {
        if (err instanceof ApiError) throw err;
      }
      throw ApiError.badRequest("Target file is a symbolic link", null, "SYMLINK_NOT_PERMITTED");
    }

    if (mustBeFile && targetLstat.isDirectory()) {
      throw ApiError.badRequest("Target storage key resolves to a directory, not a file", null, "INVALID_FILE_TYPE");
    }

    if (mustBeFile && !targetLstat.isFile()) {
      throw ApiError.badRequest("Target is not an ordinary file", null, "INVALID_FILE_TYPE");
    }

    const canonicalTarget = fs.realpathSync(resolvedTarget);
    const relCanonical = path.relative(realBase, canonicalTarget);
    if (relCanonical.startsWith("..") || path.isAbsolute(relCanonical)) {
      throw ApiError.badRequest("Canonical path escapes base upload directory", null, "PATH_TRAVERSAL_DETECTED");
    }

    return canonicalTarget;
  }

  return resolvedTarget;
}

/**
 * Safely resolves and initializes the .quarantine directory inside the canonical upload directory.
 * Strictly verifies against symbolic links, non-directories, and directory traversal.
 */
function getSafeQuarantineDir(baseUploadDir = env.uploadDir) {
  if (!baseUploadDir || typeof baseUploadDir !== "string") {
    throw ApiError.badRequest("Invalid upload directory configuration", null, "INVALID_STORAGE_PATH");
  }

  const resolvedBase = path.resolve(baseUploadDir);
  if (!fs.existsSync(resolvedBase)) {
    fs.mkdirSync(resolvedBase, { recursive: true });
  }
  const canonicalUploadDir = fs.realpathSync(resolvedBase);

  const rawQuarantinePath = path.join(canonicalUploadDir, ".quarantine");

  if (fs.existsSync(rawQuarantinePath)) {
    const stat = fs.lstatSync(rawQuarantinePath);
    if (stat.isSymbolicLink()) {
      throw ApiError.badRequest("Quarantine directory cannot be a symbolic link", null, "SYMLINK_NOT_PERMITTED");
    }
    if (!stat.isDirectory()) {
      throw ApiError.badRequest("Quarantine path must be a valid directory", null, "INVALID_FILE_TYPE");
    }
  } else {
    fs.mkdirSync(rawQuarantinePath, { recursive: true });
    const stat = fs.lstatSync(rawQuarantinePath);
    if (stat.isSymbolicLink()) {
      throw ApiError.badRequest("Quarantine directory cannot be a symbolic link", null, "SYMLINK_NOT_PERMITTED");
    }
    if (!stat.isDirectory()) {
      throw ApiError.badRequest("Quarantine path must be a valid directory", null, "INVALID_FILE_TYPE");
    }
  }

  const canonicalQuarantinePath = fs.realpathSync(rawQuarantinePath);

  const safePrefix = canonicalUploadDir.endsWith(path.sep) ? canonicalUploadDir : canonicalUploadDir + path.sep;
  if (!canonicalQuarantinePath.startsWith(safePrefix) && canonicalQuarantinePath !== canonicalUploadDir) {
    throw ApiError.badRequest("Quarantine directory escape detected", null, "PATH_TRAVERSAL_DETECTED");
  }

  return canonicalQuarantinePath;
}

module.exports = {
  getSafeBaseUploadDir,
  resolveSafeUploadPath,
  getSafeQuarantineDir
};
