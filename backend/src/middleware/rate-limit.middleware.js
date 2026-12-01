const env = require("../config/env");
const ApiError = require("../utils/ApiError");

const MAX_STORE_ENTRIES = 10000;
const registeredStores = new Set();

function cleanupStore(store, now) {
  for (const [key, entry] of store.entries()) {
    if (entry.resetAt <= now) {
      store.delete(key);
    }
  }

  // Bound memory if a flood uses many distinct keys inside one window.
  if (store.size >= MAX_STORE_ENTRIES) {
    const excess = store.size - MAX_STORE_ENTRIES + 1;
    let removed = 0;
    for (const key of store.keys()) {
      store.delete(key);
      removed += 1;
      if (removed >= excess) {
        break;
      }
    }
  }
}

/**
 * Creates a bounded in-memory fixed-window rate limiter middleware.
 */
function createRateLimiter({
  name,
  max,
  windowMs,
  keyGenerator,
  message = "Too many requests. Please try again later.",
  code = "RATE_LIMIT_EXCEEDED"
}) {
  const store = new Map();
  registeredStores.add(store);

  return function rateLimitMiddleware(req, res, next) {
    const now = Date.now();
    if (store.size > 1000) {
      cleanupStore(store, now);
    }

    const key = keyGenerator(req);
    if (!key) {
      return next();
    }

    let entry = store.get(key);
    if (!entry || entry.resetAt <= now) {
      if (store.size >= MAX_STORE_ENTRIES) {
        cleanupStore(store, now);
      }
      entry = {
        count: 0,
        resetAt: now + windowMs
      };
      store.set(key, entry);
    }

    entry.count += 1;

    const remaining = Math.max(0, max - entry.count);
    const retryAfterSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));

    res.setHeader("X-RateLimit-Limit", String(max));
    res.setHeader("X-RateLimit-Remaining", String(remaining));

    if (entry.count > max) {
      return next(
        ApiError.tooManyRequests(
          message,
          {
            limiter: name,
            retryAfterSeconds
          },
          code
        )
      );
    }

    return next();
  };
}

const loginWindowMs = env.authLoginRateLimitWindowSeconds * 1000;
const registerWindowMs = env.authRegisterRateLimitWindowSeconds * 1000;
const passwordChangeWindowMs = env.authPasswordChangeRateLimitWindowSeconds * 1000;

const loginIpRateLimiter = createRateLimiter({
  name: "auth-login-ip",
  max: env.authLoginIpRateLimitMax,
  windowMs: loginWindowMs,
  keyGenerator: (req) => `login:ip:${req.ip || "unknown"}`,
  message: "Too many login attempts from this network address. Please try again later."
});

const registerIpRateLimiter = createRateLimiter({
  name: "auth-register-ip",
  max: env.authRegisterIpRateLimitMax,
  windowMs: registerWindowMs,
  keyGenerator: (req) => `register:ip:${req.ip || "unknown"}`,
  message: "Too many registration attempts from this network address. Please try again later."
});

const loginAccountRateLimiter = createRateLimiter({
  name: "auth-login-account",
  max: env.authLoginRateLimitMax,
  windowMs: loginWindowMs,
  keyGenerator: (req) => {
    const email = req.validated?.body?.email;
    if (!email) {
      return null;
    }
    return `login:acct:${req.ip || "unknown"}:${email}`;
  },
  message: "Too many login attempts for this account. Please try again later."
});

const changePasswordRateLimiter = createRateLimiter({
  name: "auth-change-password",
  max: env.authPasswordChangeRateLimitMax,
  windowMs: passwordChangeWindowMs,
  keyGenerator: (req) => (req.user?.id ? `change-pw:user:${req.user.id}` : `change-pw:ip:${req.ip || "unknown"}`),
  message: "Too many password change attempts. Please try again later."
});

function resetAuthRateLimiters() {
  for (const store of registeredStores) {
    store.clear();
  }
}

module.exports = {
  createRateLimiter,
  loginIpRateLimiter,
  registerIpRateLimiter,
  loginAccountRateLimiter,
  changePasswordRateLimiter,
  resetAuthRateLimiters
};
