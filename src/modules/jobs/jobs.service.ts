import { ApplicationStatus, JobStatus, PayType, Prisma } from "@prisma/client";
import { prisma } from "../../config/db";
import { countryFor, formatMoney } from "../../config/countries";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../../lib/errors";
import { assertTransition } from "./jobs.state-machine";
import { notifyUser, notifyUsers } from "../notifications/notifications.service";
import { getActiveCategory, type CategoryDto } from "../categories/categories.service";
import type {
  applyToJobSchema,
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

function assertParty(job: { hirerId: string; workerId: string | null }, userId: string) {
  if (job.hirerId !== userId && job.workerId !== userId) {
    throw new ForbiddenError("You are not a party to this job request");
  }
}

/** The counterpart to notify; null while an OPEN job has no worker yet. */
function otherParty(job: { hirerId: string; workerId: string | null }, actorId: string) {
  return actorId === job.hirerId ? job.workerId : job.hirerId;
}

/** ~1.1 km grid — job/home locations shown to anyone who isn't a party. */
function approx(n: number | null) {
  return n === null ? null : Math.round(n * 100) / 100;
}

/** Category label returned with every job. */
const categoryInclude = { category: { select: { id: true, name: true, icon: true } } } as const;

/** Workers within this distance of a new open job in their category get alerted. */
const ALERT_RADIUS_KM = 25;
/** Upper bound on alerts per job, nearest first. */
const ALERT_MAX_WORKERS = 300;

const PAY_SUFFIX: Record<PayType, string> = {
  ONE_OFF: " (one-off)",
  DAILY: "/day",
  MONTHLY: "/month",
  HOURLY: "/hr",
};

/** "₦25,000 (one-off)", "$40/hr" — for push text. */
function priceText(amount: Prisma.Decimal | number, payType: PayType, currency: string) {
  return `${formatMoney(amount, currency)}${PAY_SUFFIX[payType]}`;
}

/** The client's local currency, from their profile's country. */
async function currencyFor(userId: string) {
  const profile = await prisma.profile.findUnique({ where: { userId }, select: { countryCode: true } });
  return countryFor(profile?.countryCode).currency;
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
  const category = input.categoryId ? await getActiveCategory(input.categoryId) : null;
  const currency = await currencyFor(hirerId);

  const workerId = input.workerId;
  if (!workerId) {
    return createOpenJob(hirerId, input, category, currency);
  }

  if (workerId === hirerId) {
    throw new ValidationError("Cannot create a job request targeting yourself");
  }

  const workerProfile = await prisma.profile.findUnique({
    where: { userId: workerId },
    include: { workerDetails: true },
  });
  if (!workerProfile?.workerDetails) {
    throw new NotFoundError("Target worker profile not found");
  }

  return prisma.$transaction(async (tx) => {
    const job = await tx.jobRequest.create({
      data: {
        hirerId,
        workerId,
        description: input.description,
        categoryId: category?.id,
        payType: input.payType,
        currency,
        budget: input.budget,
        currentBudget: input.budget,
        timeframe: input.timeframe,
        locationLabel: input.locationLabel,
        lat: input.lat,
        lng: input.lng,
        status: JobStatus.PENDING,
      },
      include: categoryInclude,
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
    await notifyUser(workerId, "NEW_REQUEST", { jobRequestId: job.id });
    return job;
  });
}

// Open job: posted to every nearby worker (status OPEN, no worker yet).
// Workers apply; the hirer selects one via selectApplicant. The pin sits at
// the given lat/lng, or the hirer's saved location when none is given.
async function createOpenJob(
  hirerId: string,
  input: z.infer<typeof createJobRequestSchema>,
  category: CategoryDto | null,
  currency: string,
) {
  let { lat, lng } = input;
  if (lat === undefined || lng === undefined) {
    const saved = await prisma.location.findUnique({ where: { userId: hirerId } });
    if (!saved) {
      throw new ValidationError(
        "An open job needs a location: pass lat/lng or set your location first",
      );
    }
    ({ lat, lng } = saved);
  }

  const job = await prisma.$transaction(async (tx) => {
    const job = await tx.jobRequest.create({
      data: {
        hirerId,
        workerId: null,
        description: input.description,
        categoryId: category?.id,
        payType: input.payType,
        currency,
        budget: input.budget,
        currentBudget: input.budget,
        timeframe: input.timeframe,
        locationLabel: input.locationLabel,
        lat,
        lng,
        status: JobStatus.OPEN,
      },
      include: categoryInclude,
    });
    await tx.jobStatusEvent.create({
      data: {
        jobRequestId: job.id,
        status: JobStatus.OPEN,
        changedBy: hirerId,
        metadata: { amount: input.budget.toString() },
      },
    });
    return job;
  });

  if (category) {
    // Best-effort: the job is posted either way.
    await alertNearbyWorkers(job, category, hirerId, lat, lng).catch((err) =>
      console.error("New-job alerts failed (non-fatal):", err),
    );
  }
  return job;
}

/**
 * Tells workers who do this kind of work, within ALERT_RADIUS_KM of the job,
 * that it was just posted. Everyone else still sees it on the map; this is
 * only about who gets pinged.
 */
async function alertNearbyWorkers(
  job: { id: string; budget: Prisma.Decimal; payType: PayType; currency: string; locationLabel: string | null },
  category: CategoryDto,
  hirerId: string,
  lat: number,
  lng: number,
) {
  const origin = Prisma.sql`ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography`;
  const workers = await prisma.$queryRaw<{ userId: string }[]>`
    SELECT u.id AS "userId"
    FROM worker_categories wc
    JOIN worker_details wd ON wd.id = wc.worker_details_id
    JOIN profiles p ON p.id = wd.profile_id
    JOIN users u ON u.id = p.user_id
    JOIN locations l ON l.user_id = u.id
    WHERE wc.category_id = ${category.id}
      AND u.is_suspended = false
      AND u.id <> ${hirerId}
      AND ST_DWithin(l.geog, ${origin}, ${ALERT_RADIUS_KM * 1000})
    ORDER BY ST_Distance(l.geog, ${origin}) ASC
    LIMIT ${ALERT_MAX_WORKERS};
  `;

  await notifyUsers(
    workers.map((w) => w.userId),
    "NEW_JOB_NEARBY",
    {
      jobRequestId: job.id,
      categoryId: category.id,
      categoryName: category.name,
      payType: job.payType,
      budget: job.budget.toString(),
      currency: job.currency,
      priceText: priceText(job.budget, job.payType, job.currency),
      ...(job.locationLabel ? { locationLabel: job.locationLabel } : {}),
    },
  );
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
  if (job.status === JobStatus.OPEN) {
    throw new ConflictError("Open jobs are assigned by applying and being selected by the client");
  }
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

  const otherPartyId = otherParty(job, actorId);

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
      if (otherPartyId) {
        await notifyUser(otherPartyId, "STATUS_CHANGE", { jobRequestId: jobId, status: targetStatus });
      }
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

  const otherPartyId = otherParty(job, actorId);

  return prisma
    .$transaction(async (tx) => {
      const updated = await tx.jobRequest.update({
        where: { id: jobId },
        data: { status: JobStatus.CANCELLED },
      });
      // Cancelling an OPEN job closes it to everyone still waiting on it.
      const pending = await tx.jobApplication.findMany({
        where: { jobRequestId: jobId, status: ApplicationStatus.PENDING },
        select: { workerId: true },
      });
      await tx.jobApplication.updateMany({
        where: { jobRequestId: jobId, status: ApplicationStatus.PENDING },
        data: { status: ApplicationStatus.REJECTED },
      });
      await tx.jobStatusEvent.create({
        data: {
          jobRequestId: jobId,
          status: JobStatus.CANCELLED,
          changedBy: actorId,
          metadata: { cancelledBy: actorId, reason: input.reason ?? null },
        },
      });
      return { updated, applicantIds: pending.map((a) => a.workerId) };
    })
    .then(async ({ updated, applicantIds }) => {
      if (otherPartyId) {
        await notifyUser(otherPartyId, "STATUS_CHANGE", { jobRequestId: jobId, status: "CANCELLED" });
      }
      for (const applicantId of applicantIds) {
        await notifyUser(applicantId, "STATUS_CHANGE", { jobRequestId: jobId, status: "CANCELLED" });
      }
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
    include: { ...categoryInclude, statusEvents: { orderBy: { changedAt: "asc" } } },
  });
  if (!job) throw new NotFoundError("Job request not found");

  if (job.hirerId === actorId || job.workerId === actorId) {
    return job;
  }

  // Any worker can open an OPEN job (that is what the map pins link to), but
  // sees an approximate location, no status history, and only their own
  // application.
  if (job.status !== JobStatus.OPEN) {
    throw new ForbiddenError("You are not a party to this job request");
  }
  const myApplication = await prisma.jobApplication.findUnique({
    where: { jobRequestId_workerId: { jobRequestId: jobId, workerId: actorId } },
  });
  const { statusEvents: _history, ...rest } = job;
  return { ...rest, lat: approx(job.lat), lng: approx(job.lng), myApplication };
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

  return prisma.jobRequest.findMany({ where, orderBy: { updatedAt: "desc" }, include: categoryInclude });
}

// ---------------------------------------------------------------------------
// Open-job applications
// ---------------------------------------------------------------------------

// A worker applies to an OPEN job, optionally with their own price.
// Re-applying updates a pending application or revives a withdrawn one.
export async function applyToJob(
  jobId: string,
  workerId: string,
  input: z.infer<typeof applyToJobSchema>,
) {
  const job = await getJobOrThrow(jobId);
  if (job.status !== JobStatus.OPEN) {
    throw new ConflictError("This job is no longer open");
  }
  if (job.hirerId === workerId) {
    throw new ValidationError("You cannot apply to your own job");
  }
  await assertNotSuspended(workerId, "apply to jobs");

  const profile = await prisma.profile.findUnique({
    where: { userId: workerId },
    include: { workerDetails: true },
  });
  if (!profile?.workerDetails) {
    throw new ValidationError("Set up your worker profile before applying to jobs");
  }

  const key = { jobRequestId_workerId: { jobRequestId: jobId, workerId } };
  const existing = await prisma.jobApplication.findUnique({ where: key });
  const application = await prisma.jobApplication.upsert({
    where: key,
    create: { jobRequestId: jobId, workerId, amount: input.amount, message: input.message },
    update: {
      amount: input.amount ?? null,
      message: input.message ?? null,
      status: ApplicationStatus.PENDING,
    },
  });

  if (!existing || existing.status === ApplicationStatus.WITHDRAWN) {
    await notifyUser(job.hirerId, "NEW_APPLICATION", {
      jobRequestId: jobId,
      applicationId: application.id,
    });
  }
  return application;
}

export async function withdrawApplication(jobId: string, workerId: string) {
  const application = await prisma.jobApplication.findUnique({
    where: { jobRequestId_workerId: { jobRequestId: jobId, workerId } },
  });
  if (!application) throw new NotFoundError("You have not applied to this job");
  if (application.status !== ApplicationStatus.PENDING) {
    throw new ConflictError(`Cannot withdraw an application that is ${application.status}`);
  }
  return prisma.jobApplication.update({
    where: { id: application.id },
    data: { status: ApplicationStatus.WITHDRAWN },
  });
}

// Hirer-only: who has applied, with enough of each worker's profile to choose.
export async function listApplications(jobId: string, hirerId: string) {
  const job = await getJobOrThrow(jobId);
  if (job.hirerId !== hirerId) {
    throw new ForbiddenError("Only the client who posted this job can see its applicants");
  }

  const applications = await prisma.jobApplication.findMany({
    where: { jobRequestId: jobId, status: { not: ApplicationStatus.WITHDRAWN } },
    orderBy: { createdAt: "asc" },
    include: {
      worker: {
        select: {
          id: true,
          profile: {
            select: {
              name: true,
              photoUrl: true,
              workerDetails: {
                select: {
                  profession: true,
                  experienceLevel: true,
                  expectedRate: true,
                  expectedPayType: true,
                  avgRating: true,
                  ratingCount: true,
                  categories: {
                    orderBy: { position: "asc" },
                    select: {
                      experienceLevel: true,
                      rate: true,
                      payType: true,
                      category: { select: { id: true, name: true, icon: true } },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  return applications.map(({ worker, ...application }) => ({
    ...application,
    worker: {
      id: worker.id,
      name: worker.profile?.name ?? null,
      photoUrl: worker.profile?.photoUrl ?? null,
      ...worker.profile?.workerDetails,
    },
  }));
}

// Hirer picks an applicant: the job is assigned to that worker and moves
// straight to ACCEPTED (the worker already agreed by applying) at the
// worker's asking price, or the posted budget if they didn't name one.
// Every other pending application is rejected.
export async function selectApplicant(jobId: string, applicationId: string, hirerId: string) {
  const job = await getJobOrThrow(jobId);
  if (job.hirerId !== hirerId) {
    throw new ForbiddenError("Only the client who posted this job can select an applicant");
  }
  if (job.status !== JobStatus.OPEN) {
    throw new ConflictError("This job is no longer open");
  }
  await assertNotSuspended(hirerId, "select applicants");

  const application = await prisma.jobApplication.findUnique({
    where: { id: applicationId },
    include: { worker: { select: { isSuspended: true } } },
  });
  if (!application || application.jobRequestId !== jobId) {
    throw new NotFoundError("Application not found for this job");
  }
  if (application.status !== ApplicationStatus.PENDING) {
    throw new ConflictError(`Cannot select an application that is ${application.status}`);
  }
  if (application.worker.isSuspended) {
    throw new ConflictError("This worker can no longer take jobs");
  }

  const agreedBudget = application.amount ?? job.currentBudget;

  const { updated, rejectedWorkerIds } = await prisma.$transaction(async (tx) => {
    // Conditional on status = OPEN so two concurrent selections can't both win.
    const claimed = await tx.jobRequest.updateMany({
      where: { id: jobId, status: JobStatus.OPEN },
      data: { workerId: application.workerId, status: JobStatus.ACCEPTED, currentBudget: agreedBudget },
    });
    if (claimed.count === 0) {
      throw new ConflictError("This job is no longer open");
    }

    await tx.jobApplication.update({
      where: { id: applicationId },
      data: { status: ApplicationStatus.SELECTED },
    });
    const others = await tx.jobApplication.findMany({
      where: { jobRequestId: jobId, status: ApplicationStatus.PENDING },
      select: { workerId: true },
    });
    await tx.jobApplication.updateMany({
      where: { jobRequestId: jobId, status: ApplicationStatus.PENDING },
      data: { status: ApplicationStatus.REJECTED },
    });
    await tx.jobStatusEvent.create({
      data: {
        jobRequestId: jobId,
        status: JobStatus.ACCEPTED,
        changedBy: hirerId,
        metadata: {
          applicationId,
          workerId: application.workerId,
          amount: agreedBudget.toString(),
        },
      },
    });

    return {
      updated: await tx.jobRequest.findUniqueOrThrow({ where: { id: jobId } }),
      rejectedWorkerIds: others.map((a) => a.workerId),
    };
  });

  await notifyUser(application.workerId, "STATUS_CHANGE", {
    jobRequestId: jobId,
    status: JobStatus.ACCEPTED,
    applicationStatus: "SELECTED",
  });
  for (const workerId of rejectedWorkerIds) {
    await notifyUser(workerId, "STATUS_CHANGE", { jobRequestId: jobId, applicationStatus: "REJECTED" });
  }
  return updated;
}

// Worker-side: every open job they have applied to, newest activity first.
export async function listMyApplications(workerId: string) {
  return prisma.jobApplication.findMany({
    where: { workerId },
    orderBy: { updatedAt: "desc" },
    include: {
      jobRequest: {
        select: {
          id: true,
          hirerId: true,
          description: true,
          budget: true,
          currentBudget: true,
          timeframe: true,
          locationLabel: true,
          status: true,
          createdAt: true,
          payType: true,
          currency: true,
          ...categoryInclude,
        },
      },
    },
  });
}
