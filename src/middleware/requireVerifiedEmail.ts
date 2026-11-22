import type { NextFunction, Request, Response } from "express";
import { AppError } from "../lib/errors";

/**
 * Posting and applying to jobs need a verified email, so people can't act
 * under an address they don't own. Browsing stays open. Google/Apple sign-ins
 * are verified by the provider. The app shows a "verify your email" prompt
 * on code EMAIL_NOT_VERIFIED.
 */
export function requireVerifiedEmail(req: Request, _res: Response, next: NextFunction) {
  if (!req.user?.emailVerified) {
    next(new AppError(403, "Please verify your email address first. Check your inbox for the link.", "EMAIL_NOT_VERIFIED"));
    return;
  }
  next();
}
