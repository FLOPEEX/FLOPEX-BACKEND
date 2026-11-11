import { JobStatus } from "@prisma/client";
import { ConflictError } from "../../lib/errors";

// FR-JOB-03: request moves pending -> accepted -> in_progress ->
// completed/cancelled. COMPLETED is reachable only through the mutual
// confirmation path in jobs.service.ts (confirmCompletion), never a direct
// actor-driven transition — it is deliberately absent from IN_PROGRESS's
// allowed list below to make that structurally enforced, not just convention.
export const JOB_TRANSITIONS: Record<JobStatus, JobStatus[]> = {
  // OPEN -> ACCEPTED happens only via selectApplicant in jobs.service.ts
  // (respondToJobRequest rejects OPEN jobs outright).
  OPEN: [JobStatus.ACCEPTED, JobStatus.CANCELLED],
  PENDING: [JobStatus.ACCEPTED, JobStatus.REJECTED, JobStatus.COUNTERED, JobStatus.CANCELLED],
  COUNTERED: [
    JobStatus.ACCEPTED,
    JobStatus.COUNTERED,
    JobStatus.REJECTED,
    JobStatus.CANCELLED,
  ],
  ACCEPTED: [JobStatus.IN_PROGRESS, JobStatus.CANCELLED],
  IN_PROGRESS: [JobStatus.CANCELLED],
  COMPLETED: [],
  REJECTED: [],
  CANCELLED: [],
};

export function assertTransition(from: JobStatus, to: JobStatus) {
  if (!JOB_TRANSITIONS[from].includes(to)) {
    throw new ConflictError(`Cannot transition job from ${from} to ${to}`);
  }
}

/** Internal-only transition used exclusively by the mutual-completion path. */
export function assertCompletion(from: JobStatus) {
  if (from !== JobStatus.IN_PROGRESS) {
    throw new ConflictError(`Cannot complete a job in status ${from}`);
  }
}
