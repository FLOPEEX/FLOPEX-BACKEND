import { z } from "zod";

export const createJobRequestSchema = z.object({
  workerId: z.string().uuid(),
  description: z.string().trim().min(1).max(2000),
  budget: z.number().positive(),
  timeframe: z.string().trim().min(1).max(120),
  locationLabel: z.string().trim().max(160).optional(),
});

export const respondToJobSchema = z
  .object({
    action: z.enum(["ACCEPT", "REJECT", "COUNTER"]),
    amount: z.number().positive().optional(),
  })
  .refine((data) => data.action !== "COUNTER" || data.amount !== undefined, {
    message: "amount is required when action is COUNTER",
    path: ["amount"],
  });

export const cancelJobSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

export const listJobsQuerySchema = z.object({
  status: z
    .enum(["PENDING", "ACCEPTED", "REJECTED", "COUNTERED", "IN_PROGRESS", "COMPLETED", "CANCELLED"])
    .optional(),
  role: z.enum(["hirer", "worker"]).optional(),
});
