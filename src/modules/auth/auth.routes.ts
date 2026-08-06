import { Router } from "express";
import { authenticate } from "../../middleware/auth";
import { asyncHandler } from "../../lib/asyncHandler";
import { getMe } from "./auth.controller";

const router = Router();

// FR-AUTH-01/02/03: the act of calling this with a valid Firebase token IS
// sign-in/registration — the `authenticate` middleware upserts the User row.
router.get("/me", authenticate, asyncHandler(getMe));

export default router;
