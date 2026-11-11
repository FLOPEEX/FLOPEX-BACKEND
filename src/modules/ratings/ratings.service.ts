import { JobStatus } from "@prisma/client";
import { prisma } from "../../config/db";
import { ConflictError, ForbiddenError, NotFoundError } from "../../lib/errors";
import { notifyUser } from "../notifications/notifications.service";
import type { createRatingSchema } from "./ratings.schemas";
import type { z } from "zod";

// FR-RAT-01: both parties rate each other, but ONLY after mutual completion
// (FR-JOB-04). This is enforced here, server-side, against the JobRequest
// row itself — never trusted from the client.
export async function createRating(
  jobId: string,
  raterId: string,
  input: z.infer<typeof createRatingSchema>,
) {
  const { rating, rateeId } = await prisma.$transaction(async (tx) => {
    const job = await tx.jobRequest.findUnique({ where: { id: jobId } });
    if (!job) throw new NotFoundError("Job request not found");
    if (job.hirerId !== raterId && job.workerId !== raterId) {
      throw new ForbiddenError("You are not a party to this job request");
    }
    if (
      job.status !== JobStatus.COMPLETED ||
      !job.workerId ||
      !job.hirerConfirmedAt ||
      !job.workerConfirmedAt
    ) {
      throw new ConflictError(
        "Rating unlocks only after both parties have confirmed job completion",
      );
    }

    const rateeId = raterId === job.hirerId ? job.workerId : job.hirerId;

    const existing = await tx.rating.findUnique({
      where: { jobRequestId_raterId: { jobRequestId: jobId, raterId } },
    });
    if (existing) {
      throw new ConflictError("You have already rated this job");
    }

    const rating = await tx.rating.create({
      data: {
        jobRequestId: jobId,
        raterId,
        rateeId,
        stars: input.stars,
        comment: input.comment,
      },
    });

    // FR-RAT-02: recompute avg_rating on the ratee's worker profile, if they
    // have one (only WorkerDetails carries an aggregate rating field —
    // HirerDetails isn't part of discovery ranking per the data model).
    const rateeProfile = await tx.profile.findUnique({
      where: { userId: rateeId },
      include: { workerDetails: true },
    });
    if (rateeProfile?.workerDetails) {
      const agg = await tx.rating.aggregate({
        where: { rateeId },
        _avg: { stars: true },
        _count: true,
      });
      await tx.workerDetails.update({
        where: { id: rateeProfile.workerDetails.id },
        data: {
          avgRating: agg._avg.stars ?? 0,
          ratingCount: agg._count,
        },
      });
    }

    return { rating, rateeId };
  });

  await notifyUser(rateeId, "RATING_RECEIVED", { jobRequestId: jobId, stars: input.stars });

  return rating;
}

export async function listRatingsForUser(userId: string) {
  return prisma.rating.findMany({
    where: { rateeId: userId },
    orderBy: { createdAt: "desc" },
  });
}
