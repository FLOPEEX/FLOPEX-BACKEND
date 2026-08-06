import type { NextFunction, Request, Response } from "express";
import { ForbiddenError } from "../lib/errors";

export function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  if (!req.user?.isAdmin) {
    next(new ForbiddenError("Admin access required"));
    return;
  }
  next();
}
