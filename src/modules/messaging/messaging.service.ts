import { prisma } from "../../config/db";
import { ConflictError, ForbiddenError, NotFoundError } from "../../lib/errors";
import { notifyUser } from "../notifications/notifications.service";
import type { listMessagesQuerySchema, sendMessageSchema } from "./messaging.schemas";
import type { z } from "zod";

async function assertJobParty(jobId: string, userId: string) {
  const job = await prisma.jobRequest.findUnique({
    where: { id: jobId },
    select: { id: true, hirerId: true, workerId: true },
  });
  if (!job) throw new NotFoundError("Job request not found");
  if (job.hirerId !== userId && job.workerId !== userId) {
    throw new ForbiddenError("You are not a party to this job request");
  }
  return job;
}

// FR-MSG-01: no separate Thread entity — the thread IS the job request,
// created implicitly the moment a JobRequest exists (FR-JOB-01).
export async function sendMessage(
  jobId: string,
  senderId: string,
  input: z.infer<typeof sendMessageSchema>,
) {
  const job = await assertJobParty(jobId, senderId);
  // An OPEN job has no worker yet, so there is nobody to message.
  if (!job.workerId) {
    throw new ConflictError("Messaging opens once a worker has been selected for this job");
  }
  const message = await prisma.message.create({
    data: { jobRequestId: jobId, senderId, body: input.body },
  });

  const recipientId = senderId === job.hirerId ? job.workerId : job.hirerId;
  await notifyUser(recipientId, "NEW_MESSAGE", { jobRequestId: jobId, messageId: message.id });

  return message;
}

// FR-MSG-02/03: cheap paginated fetch for client-side polling (5-10s
// interval), no persistent connection.
export async function listMessages(
  jobId: string,
  userId: string,
  query: z.infer<typeof listMessagesQuerySchema>,
) {
  await assertJobParty(jobId, userId);

  return prisma.message.findMany({
    where: { jobRequestId: jobId },
    orderBy: [{ sentAt: "asc" }, { id: "asc" }],
    take: query.limit,
    ...(query.after
      ? { cursor: { id: query.after }, skip: 1 }
      : {}),
  });
}
