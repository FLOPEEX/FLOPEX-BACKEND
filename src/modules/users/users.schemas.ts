import { z } from "zod";
import { COUNTRY_CODES } from "../../config/countries";

/** ISO country code from GET /countries. */
const countryCode = z.enum(COUNTRY_CODES, {
  errorMap: () => ({ message: "Choose a supported country (GET /countries)" }),
});

export const createProfileSchema = z.object({
  activeRole: z.enum(["WORKER", "HIRER"]),
  name: z.string().trim().min(1).max(120),
  photoUrl: z.string().url().optional(),
  // Defaults to Nigeria for older app versions.
  countryCode: countryCode.optional(),
});

// Changing country only affects prices set afterwards: existing jobs keep
// the currency they were posted in.
export const updateProfileSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  photoUrl: z.string().url().nullable().optional(),
  countryCode: countryCode.optional(),
});

export const switchRoleSchema = z.object({
  activeRole: z.enum(["WORKER", "HIRER"]),
});

export const payTypeSchema = z.enum(["ONE_OFF", "DAILY", "MONTHLY", "HOURLY"]);

/** One of a worker's categories, with its own experience, rate and answers. */
export const workerCategoryInputSchema = z
  .object({
    categoryId: z.string().trim().min(1).max(60),
    experienceLevel: z.string().trim().min(1).max(40),
    // Omit both for "ask for a quote".
    rate: z.number().positive().optional(),
    payType: payTypeSchema.optional(),
    bio: z.string().trim().max(1000).optional(),
    // Answers to the category's questions (GET /categories), keyed by question key.
    answers: z.record(z.union([z.string(), z.number(), z.boolean()])).optional(),
  })
  .refine((c) => c.rate === undefined || c.payType !== undefined, {
    message: "payType is required with a rate (per job, day, month or hour)",
    path: ["payType"],
  });

/** 1–3 categories, no repeats; the first is the worker's headline trade. */
export const workerCategoriesSchema = z
  .array(workerCategoryInputSchema)
  .min(1)
  .max(3)
  .refine((list) => new Set(list.map((c) => c.categoryId)).size === list.length, {
    message: "Each category can only be listed once",
  });

export const putWorkerCategoriesSchema = z.object({ categories: workerCategoriesSchema });

// FR-PRO-01: location, experience, availability required; bio, photo,
// expected rate optional. (location comes from the separate Location upsert
// in the discovery module, not here.) New clients send `categories`; the
// legacy single free-text `profession` + `experienceLevel` still works for
// older app versions.
export const upsertWorkerDetailsSchema = z
  .object({
    profession: z.string().trim().min(1).max(80).optional(),
    experienceLevel: z.string().trim().min(1).max(40).optional(),
    availability: z.string().trim().min(1).max(80),
    bio: z.string().trim().max(1000).optional(),
    expectedRate: z.number().positive().optional(),
    expectedPayType: payTypeSchema.optional(),
    categories: workerCategoriesSchema.optional(),
  })
  .refine((d) => d.categories !== undefined || (d.profession && d.experienceLevel), {
    message: "Send categories (or, from older apps, profession and experienceLevel)",
    path: ["categories"],
  });

// FR-PRO-02: minimal profile, no verification required.
export const upsertHirerDetailsSchema = z.object({
  locationLabel: z.string().trim().max(160).optional(),
});
