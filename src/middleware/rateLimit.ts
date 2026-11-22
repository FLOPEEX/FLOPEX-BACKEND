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
export const signupLimiter = limiter(60, 10);
/** Each call sends an email, so it gets the tightest cap. */
export const forgotPasswordLimiter = limiter(15, 5);
