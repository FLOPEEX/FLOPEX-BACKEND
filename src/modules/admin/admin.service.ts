import { prisma } from "../../config/db";
import { ForbiddenError, NotFoundError, ValidationError } from "../../lib/errors";
import { notifyUser } from "../notifications/notifications.service";
import type { createReportSchema } from "./admin.schemas";
import type { z } from "zod";

// FR-ADM-01: either party can report the other from a job thread.
export async function createReport(
  reporterId: string,
  input: z.infer<typeof createReportSchema>,
) {
  if (input.reportedId === reporterId) {
    throw new ValidationError("Cannot report yourself");
  }

  if (input.jobRequestId) {
    const job = await prisma.jobRequest.findUnique({ where: { id: input.jobRequestId } });
    if (!job) throw new NotFoundError("Job request not found");
    const parties = [job.hirerId, job.workerId];
    if (!parties.includes(reporterId) || !parties.includes(input.reportedId)) {
      throw new ForbiddenError("Report must reference the two parties of the job request");
    }
  }

  return prisma.report.create({
    data: {
      reporterId,
      reportedId: input.reportedId,
      jobRequestId: input.jobRequestId,
      reason: input.reason,
    },
  });
}

export async function listReports() {
  return prisma.report.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      reporter: { select: { id: true, email: true } },
      reported: { select: { id: true, email: true, isSuspended: true } },
    },
  });
}

// FR-ADM-02: suspend a flagged account. Existing data is preserved — the
// suspension is enforced only at the specific create/accept mutations in
// jobs.service.ts, not by revoking access wholesale.
export async function suspendUser(userId: string) {
  const user = await prisma.user.update({
    where: { id: userId },
    data: { isSuspended: true },
  });
  await notifyUser(userId, "ACCOUNT_SUSPENDED", {});
  return user;
}

export async function unsuspendUser(userId: string) {
  return prisma.user.update({ where: { id: userId }, data: { isSuspended: false } });
}

// FR-ADM-03: minimal internal listing — no full dashboard required.
// Prisma Studio (`npm run prisma:studio`) covers ad-hoc inspection beyond this.
export async function listUsers() {
  return prisma.user.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      email: true,
      isAdmin: true,
      isSuspended: true,
      createdAt: true,
      profile: { select: { name: true, activeRole: true } },
    },
  });
}
