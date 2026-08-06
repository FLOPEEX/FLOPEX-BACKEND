import { JobStatus, Prisma } from "@prisma/client";
import { prisma } from "../../config/db";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../../lib/errors";
import { assertTransition } from "./jobs.state-machine";
import { notifyUser } from "../notifications/notifications.service";
import type {
  cancelJobSchema,
  createJobRequestSchema,
  listJobsQuerySchema,
  respondToJobSchema,
} from "./jobs.schemas";
import type { z } from "zod";

async function getJobOrThrow(jobId: string) {
  const job = await prisma.jobRequest.findUnique({ where: { id: jobId } });
  if (!job) throw new NotFoundError("Job request not found");
  return job;
}

function assertParty(job: { hirerId: string; workerId: string }, userId: string) {
  if (job.hirerId !== userId && job.workerId !== userId) {
    throw new ForbiddenError("You are not a party to this job request");
  }
}

// FR-ADM-02: suspension blocks creating/accepting new job requests only —
// checked here rather than at the auth gate so a suspended user can still
// view and message on jobs already in flight.
async function assertNotSuspended(userId: string, action: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (user.isSuspended) {
    throw new ForbiddenError(`Suspended accounts cannot ${action}`);
  }
}

// FR-JOB-01: hirer creates a request; stored as PENDING.
export async function createJobRequest(
  hirerId: string,
  input: z.infer<typeof createJobRequestSchema>,
) {
  await assertNotSuspended(hirerId, "create job requests");

  if (input.workerId === hirerId) {
    throw new ValidationError("Cannot create a job request targeting yourself");
  }

  const workerProfile = await prisma.profile.findUnique({
    where: { userId: input.workerId },
    include: { workerDetails: true },
  });
  if (!workerProfile?.workerDetails) {
    throw new NotFoundError("Target worker profile not found");
  }

  return prisma.$transaction(async (tx) => {
    const job = await tx.jobRequest.create({
      data: {
        hirerId,
        workerId: input.workerId,
        description: input.description,
        budget: input.budget,
        currentBudget: input.budget,
        timeframe: input.timeframe,
        locationLabel: input.locationLabel,
        status: JobStatus.PENDING,
      },
    });
    await tx.jobStatusEvent.create({
      data: {
        jobRequestId: job.id,
        status: JobStatus.PENDING,
        changedBy: hirerId,
        metadata: { amount: input.budget.toString() },
      },
    });
    return job;
  }).then(async (job) => {
    await notifyUser(input.workerId, "NEW_REQUEST", { jobRequestId: job.id });
    return job;
  });
}

const ACTION_TO_STATUS: Record<z.infer<typeof respondToJobSchema>["action"], JobStatus> = {
  ACCEPT: JobStatus.ACCEPTED,
  REJECT: JobStatus.REJECTED,
  COUNTER: JobStatus.COUNTERED,
};

// FR-JOB-02: worker responds to a pending request; a counter can then be
// answered by the hirer, and so on — whoever did NOT make the most recent
// counter-offer is the only one allowed to respond next.
export async function respondToJobRequest(
  jobId: string,
  actorId: string,
  input: z.infer<typeof respondToJobSchema>,
) {
  const job = await getJobOrThrow(jobId);
  assertParty(job, actorId);

  const targetStatus = ACTION_TO_STATUS[input.action];
  assertTransition(job.status, targetStatus);

  if (input.action === "ACCEPT") {
    await assertNotSuspended(actorId, "accept job requests");
  }

  if (job.status === JobStatus.PENDING) {
    if (actorId !== job.workerId) {
      throw new ForbiddenError("Only the worker can respond to a pending request");
    }
  } else if (job.status === JobStatus.COUNTERED) {
    const lastCounter = await prisma.jobStatusEvent.findFirst({
      where: { jobRequestId: jobId, status: JobStatus.COUNTERED },
      orderBy: { changedAt: "desc" },
    });
    if (lastCounter && lastCounter.changedBy === actorId) {
      throw new ForbiddenError("Waiting on the other party to respond to your counter-offer");
    }
  }

  const otherPartyId = actorId === job.hirerId ? job.workerId : job.hirerId;

  return prisma
    .$transaction(async (tx) => {
      const updated = await tx.jobRequest.update({
        where: { id: jobId },
        data: {
          status: targetStatus,
          ...(input.action === "COUNTER" ? { currentBudget: input.amount } : {}),
        },
      });
      await tx.jobStatusEvent.create({
        data: {
          jobRequestId: jobId,
          status: targetStatus,
          changedBy: actorId,
          metadata:
            input.action === "COUNTER" ? { amount: input.amount!.toString() } : undefined,
        },
      });
      return updated;
    })
    .then(async (updated) => {
      await notifyUser(otherPartyId, "STATUS_CHANGE", { jobRequestId: jobId, status: targetStatus });
      return updated;
    });
}

export async function startJob(jobId: string, actorId: string) {
  const job = await getJobOrThrow(jobId);
  assertParty(job, actorId);
  assertTransition(job.status, JobStatus.IN_PROGRESS);

  return prisma.$transaction(async (tx) => {
    const updated = await tx.jobRequest.update({
      where: { id: jobId },
      data: { status: JobStatus.IN_PROGRESS },
    });
    await tx.jobStatusEvent.create({
      data: { jobRequestId: jobId, status: JobStatus.IN_PROGRESS, changedBy: actorId },
    });
    return updated;
  });
}

// FR-JOB-05: either party can cancel before completion.
export async function cancelJob(
  jobId: string,
  actorId: string,
  input: z.infer<typeof cancelJobSchema>,
) {
  const job = await getJobOrThrow(jobId);
  assertParty(job, actorId);
  assertTransition(job.status, JobStatus.CANCELLED);

  const otherPartyId = actorId === job.hirerId ? job.workerId : job.hirerId;

  return prisma
    .$transaction(async (tx) => {
      const updated = await tx.jobRequest.update({
        where: { id: jobId },
        data: { status: JobStatus.CANCELLED },
      });
      await tx.jobStatusEvent.create({
        data: {
          jobRequestId: jobId,
          status: JobStatus.CANCELLED,
          changedBy: actorId,
          metadata: { cancelledBy: actorId, reason: input.reason ?? null },
        },
      });
      return updated;
    })
    .then(async (updated) => {
      await notifyUser(otherPartyId, "STATUS_CHANGE", { jobRequestId: jobId, status: "CANCELLED" });
      return updated;
    });
}

// FR-JOB-04: both hirer and worker must independently confirm completion
// before the rating prompt unlocks (enforced server-side in ratings.service.ts).
export async function confirmCompletion(jobId: string, actorId: string) {
  const job = await getJobOrThrow(jobId);
  assertParty(job, actorId);

  if (job.status !== JobStatus.IN_PROGRESS) {
    throw new ConflictError(`Cannot confirm completion for a job in status ${job.status}`);
  }

  const isHirer = actorId === job.hirerId;
  const alreadyConfirmed = isHirer ? job.hirerConfirmedAt : job.workerConfirmedAt;
  if (alreadyConfirmed) {
    throw new ConflictError("You have already confirmed completion for this job");
  }

  return prisma.$transaction(async (tx) => {
    const confirmedAt = new Date();
    const updated = await tx.jobRequest.update({
      where: { id: jobId },
      data: isHirer ? { hirerConfirmedAt: confirmedAt } : { workerConfirmedAt: confirmedAt },
    });

    await tx.jobStatusEvent.create({
      data: {
        jobRequestId: jobId,
        status: JobStatus.IN_PROGRESS,
        changedBy: actorId,
        metadata: { confirmedBy: isHirer ? "hirer" : "worker" },
      },
    });

    const bothConfirmed = updated.hirerConfirmedAt && updated.workerConfirmedAt;
    if (!bothConfirmed) {
      return updated;
    }

    const completed = await tx.jobRequest.update({
      where: { id: jobId },
      data: { status: JobStatus.COMPLETED },
    });
    await tx.jobStatusEvent.create({
      data: { jobRequestId: jobId, status: JobStatus.COMPLETED, changedBy: actorId },
    });
    return completed;
  });
}

export async function getJob(jobId: string, actorId: string) {
  const job = await prisma.jobRequest.findUnique({
    where: { id: jobId },
    include: { statusEvents: { orderBy: { changedAt: "asc" } } },
  });
  if (!job) throw new NotFoundError("Job request not found");
  assertParty(job, actorId);
  return job;
}

export async function listJobs(userId: string, filters: z.infer<typeof listJobsQuerySchema>) {
  const where: Prisma.JobRequestWhereInput = {
    ...(filters.role === "hirer"
      ? { hirerId: userId }
      : filters.role === "worker"
        ? { workerId: userId }
        : { OR: [{ hirerId: userId }, { workerId: userId }] }),
    ...(filters.status ? { status: filters.status } : {}),
  };

  return prisma.jobRequest.findMany({ where, orderBy: { updatedAt: "desc" } });
}
