import { z } from "zod";

export const upsertLocationSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

// FR-DIS-01/02/03/04: map+list share this query; radius in km, profession
// filter must work at MVP (FR-DIS-04), rating filter can slip.
export const nearbyWorkersQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  radiusKm: z.coerce.number().positive().max(200).default(25),
  profession: z.string().trim().min(1).max(80).optional(),
  // Category id from GET /categories — matches any of a worker's categories.
  category: z.string().trim().min(1).max(60).optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
  limit: z.coerce.number().int().positive().max(100).default(50),
});

// Worker-side map: nearby hirers (potential clients). Defaults mirror the
// worker query so both maps show the same 25 km area.
export const nearbyClientsQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  radiusKm: z.coerce.number().positive().max(200).default(25),
  // Hide hirers whose last location ping is older than this — stale pins
  // send workers chasing clients who have long since left the area.
  activeWithinDays: z.coerce.number().int().positive().max(365).default(30),
  limit: z.coerce.number().int().positive().max(100).default(50),
});

// Worker-side map feed: one pin per job — every OPEN job nearby plus any
// active request sent directly to this worker.
export const nearbyJobsQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  radiusKm: z.coerce.number().positive().max(200).default(25),
  // Open jobs older than this are hidden — a week-old "fix my tap today" is noise.
  postedWithinDays: z.coerce.number().int().positive().max(365).default(30),
  // Only jobs in this category. Without it every nearby job is returned —
  // workers can browse (and share) jobs outside their own trades too.
  category: z.string().trim().min(1).max(60).optional(),
  limit: z.coerce.number().int().positive().max(100).default(50),
});
