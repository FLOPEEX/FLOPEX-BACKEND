import { z } from "zod";

export const createProfileSchema = z.object({
  activeRole: z.enum(["WORKER", "HIRER"]),
  name: z.string().trim().min(1).max(120),
  photoUrl: z.string().url().optional(),
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  photoUrl: z.string().url().nullable().optional(),
});

export const switchRoleSchema = z.object({
  activeRole: z.enum(["WORKER", "HIRER"]),
});

// FR-PRO-01: profession, location, experience, availability required;
// bio, photo, expected rate optional. (location comes from the separate
// Location upsert in the discovery module, not here.)
export const upsertWorkerDetailsSchema = z.object({
  profession: z.string().trim().min(1).max(80),
  experienceLevel: z.string().trim().min(1).max(40),
  availability: z.string().trim().min(1).max(80),
  bio: z.string().trim().max(1000).optional(),
  expectedRate: z.number().positive().optional(),
});

// FR-PRO-02: minimal profile, no verification required.
export const upsertHirerDetailsSchema = z.object({
  locationLabel: z.string().trim().max(160).optional(),
});
