import { z } from "zod";

export const createReportSchema = z.object({
  reportedId: z.string().uuid(),
  jobRequestId: z.string().uuid().optional(),
  reason: z.string().trim().min(1).max(1000),
});
