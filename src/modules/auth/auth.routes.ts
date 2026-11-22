import { Router } from "express";
import { authenticate } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import {
  forgotPasswordLimiter,
  loginLimiter,
  loginPerEmailLimiter,
  signupLimiter,
} from "../../middleware/rateLimit";
import { asyncHandler } from "../../lib/asyncHandler";
import * as controller from "./auth.controller";
import {
  appleSignInSchema,
  forgotPasswordSchema,
  googleSignInSchema,
  loginSchema,
  refreshTokenSchema,
  signupSchema,
} from "./auth.schemas";

const router = Router();

// FR-AUTH-02: creates the Firebase account directly (email/password),
// upserts the matching User row and sends the verification email, returning
// tokens in the same response so the client is signed in straight away.
router.post("/signup", signupLimiter, validate(signupSchema), asyncHandler(controller.signup));

// FR-AUTH-02: email/password login via the Identity Toolkit REST API —
// capped per IP and per account.
router.post(
  "/login",
  loginLimiter,
  validate(loginSchema),
  loginPerEmailLimiter,
  asyncHandler(controller.login),
);

// Social sign-in: the app gets an ID token from Google / Apple on the device
// and trades it for Flopex (Firebase) tokens here. First sign-in = sign-up.
router.post("/google", loginLimiter, validate(googleSignInSchema), asyncHandler(controller.google));
router.post("/apple", loginLimiter, validate(appleSignInSchema), asyncHandler(controller.apple));

// FR-AUTH-03: exchanges a refresh token for a new ID token so the client can
// stay signed in without re-entering credentials.
router.post(
  "/refresh-token",
  validate(refreshTokenSchema),
  asyncHandler(controller.refreshToken),
);

router.post(
  "/forgot-password",
  forgotPasswordLimiter,
  validate(forgotPasswordSchema),
  asyncHandler(controller.forgotPassword),
);

// Resend the "verify your email" link. Each call sends an email.
router.post(
  "/send-verification-email",
  forgotPasswordLimiter,
  authenticate,
  asyncHandler(controller.sendVerificationEmail),
);

// Accept the current Terms & Privacy Policy (after a social sign-in, or
// when the version changes).
router.post("/accept-terms", authenticate, asyncHandler(controller.acceptTerms));

// Custom token for the Firebase client SDK — used only to verify a phone
// number by SMS on the device.
router.post("/firebase-token", authenticate, asyncHandler(controller.firebaseToken));

// Revokes all of this user's refresh tokens server-side and ends the ID
// tokens already issued.
router.post("/logout", authenticate, asyncHandler(controller.logout));

// FR-AUTH-01/02/03: the act of calling this with a valid Firebase token IS
// sign-in/registration — the `authenticate` middleware upserts the User row.
router.get("/me", authenticate, asyncHandler(controller.getMe));

export default router;
