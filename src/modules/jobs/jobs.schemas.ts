import { z } from "zod";

// Omit workerId to post an OPEN job to all nearby workers. lat/lng mark where
// the work happens; for open jobs they default to the hirer's saved location.
export const createJobRequestSchema = z
  .object({
    workerId: z.string().uuid().optional(),
    description: z.string().trim().min(1).max(2000),
    // From GET /categories. Optional only so older app versions keep working;
    // without one, an open job reaches the map but alerts nobody.
    categoryId: z.string().trim().min(1).max(60).optional(),
    // How `budget` is meant: the whole job, or per day / month / hour.
    payType: z.enum(["ONE_OFF", "DAILY", "MONTHLY", "HOURLY"]).default("ONE_OFF"),
    budget: z.number().positive(),
    timeframe: z.string().trim().min(1).max(120),
    locationLabel: z.string().trim().max(160).optional(),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
  })
  .refine((data) => (data.lat === undefined) === (data.lng === undefined), {
    message: "lat and lng must be provided together",
    path: ["lat"],
  });

export const applyToJobSchema = z.object({
  // Omit to accept the posted budget as-is.
  amount: z.number().positive().optional(),
  message: z.string().trim().max(500).optional(),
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
    .enum(["OPEN", "PENDING", "ACCEPTED", "REJECTED", "COUNTERED", "IN_PROGRESS", "COMPLETED", "CANCELLED"])
    .optional(),
  role: z.enum(["hirer", "worker"]).optional(),
});
