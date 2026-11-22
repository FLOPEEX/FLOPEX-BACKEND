import rateLimit from "express-rate-limit";

// Per-IP caps on the unauthenticated auth endpoints, against password
// guessing, signup spam and reset-email floods. Kept generous because many
// Nigerian mobile users share one carrier IP (CGNAT).
//
// The counters live in memory, so on Vercel each warm serverless instance
// counts on its own — a speed bump, not a hard guarantee. Move to a shared
// store (e.g. Upstash Redis) if abuse becomes real.
function limiter(windowMinutes: number, max: number) {
  return rateLimit({
    windowMs: windowMinutes * 60_000,
    limit: max,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: {
      error: { code: "TOO_MANY_REQUESTS", message: "Too many attempts, please try again later." },
    },
  });
}

export const loginLimiter = limiter(15, 20);

/**
 * Per-account cap on top of the per-IP one: stops slow password guessing
 * against a single email from many IPs. 10 tries per 15 minutes.
 */
export const loginPerEmailLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  keyGenerator: (req) => `email:${String(req.body?.email ?? "").trim().toLowerCase()}`,
  message: {
    error: {
      code: "TOO_MANY_REQUESTS",
      message: "Too many tries for this account. Wait 15 minutes or reset your password.",
    },
  },
});
export const signupLimiter = limiter(60, 10);
/** Each call sends an email, so it gets the tightest cap. */
export const forgotPasswordLimiter = limiter(15, 5);
