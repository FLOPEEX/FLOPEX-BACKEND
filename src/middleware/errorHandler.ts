import { randomBytes } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { AppError } from "../lib/errors";

// Must be registered last, after all routes — Express identifies error
// middleware by arity (4 params), so _next must stay even though unused.
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({ error: { code: err.code, message: err.message } });
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      res.status(409).json({ error: { code: "CONFLICT", message: "Duplicate record" } });
      return;
    }
    if (err.code === "P2025") {
      res.status(404).json({ error: { code: "NOT_FOUND", message: "Record not found" } });
      return;
    }
  }

  // A short reference the client gets back, so "it failed" from a tester can
  // be found in Vercel › Logs by searching for it.
  const ref = randomBytes(4).toString("hex");
  console.error(
    JSON.stringify({
      level: "error",
      ref,
      method: req.method,
      path: req.originalUrl.split("?")[0],
      userId: req.user?.id ?? null,
      error: err instanceof Error ? { name: err.name, message: err.message, stack: err.stack } : String(err),
    }),
  );
  res.status(500).json({ error: { code: "INTERNAL_ERROR", message: `Something went wrong (ref ${ref})`, ref } });
}
