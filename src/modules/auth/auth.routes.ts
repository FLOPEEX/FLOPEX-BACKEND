import { Router } from "express";
import { authenticate } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { forgotPasswordLimiter, loginLimiter, signupLimiter } from "../../middleware/rateLimit";
import { asyncHandler } from "../../lib/asyncHandler";
import * as controller from "./auth.controller";
import {
  forgotPasswordSchema,
  loginSchema,
  refreshTokenSchema,
  signupSchema,
} from "./auth.schemas";

const router = Router();

// FR-AUTH-02: creates the Firebase account directly (email/password) and
// upserts the matching User row, returning tokens in the same response so the
// client doesn't need a second round trip before it's fully signed in.
router.post("/signup", signupLimiter, validate(signupSchema), asyncHandler(controller.signup));

// FR-AUTH-02: email/password login via the Identity Toolkit REST API.
router.post("/login", loginLimiter, validate(loginSchema), asyncHandler(controller.login));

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

// Revokes all of this user's refresh tokens server-side; the client discards
// its local copy of the ID/refresh token as usual.
router.post("/logout", authenticate, asyncHandler(controller.logout));

// FR-AUTH-01/02/03: the act of calling this with a valid Firebase token IS
// sign-in/registration — the `authenticate` middleware upserts the User row.
router.get("/me", authenticate, asyncHandler(controller.getMe));

export default router;
