import type { NextFunction, Request, Response } from "express";
import { firebaseAuth } from "../config/firebase";
import { prisma } from "../config/db";
import { UnauthorizedError, ForbiddenError } from "../lib/errors";

/**
 * FR-AUTH-01/02/03: verifies the Firebase ID token on every request, and
 * upserts a User row by firebase_uid on first-seen token (no separate
 * registration form required — sign-in IS registration).
 */
export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) {
      throw new UnauthorizedError("Missing bearer token");
    }
    const token = header.slice("Bearer ".length);

    const decoded = await firebaseAuth.verifyIdToken(token);
    if (!decoded.email) {
      throw new UnauthorizedError("Firebase account has no email on file");
    }

    const user = await prisma.user.upsert({
      where: { firebaseUid: decoded.uid },
      update: {},
      create: {
        firebaseUid: decoded.uid,
        email: decoded.email,
        authProvider: decoded.firebase.sign_in_provider,
      },
    });

    // FR-ADM-02: suspension blocks creating/accepting new job requests only
    // (enforced at the point of those specific mutations in jobs.service.ts)
    // — existing data stays reachable, so a suspended user can still view
    // and message on jobs already in flight.
    req.user = {
      id: user.id,
      firebaseUid: user.firebaseUid,
      email: user.email,
      isAdmin: user.isAdmin,
      isSuspended: user.isSuspended,
    };
    next();
  } catch (err) {
    if (err instanceof UnauthorizedError || err instanceof ForbiddenError) {
      next(err);
      return;
    }
    next(new UnauthorizedError("Invalid or expired token"));
  }
}
