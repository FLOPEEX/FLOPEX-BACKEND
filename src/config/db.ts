import { PrismaClient } from "@prisma/client";

declare global {
  // eslint-disable-next-line no-var
  var __prisma: PrismaClient | undefined;
}

// Global-var pattern avoids exhausting the Supabase connection pool during
// tsx watch hot-reloads in development, which would otherwise instantiate a
// fresh PrismaClient (and connection pool) on every file change.
export const prisma =
  global.__prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV === "development") {
  global.__prisma = prisma;
}
