import type { Prisma } from "@prisma/client";
import { prisma } from "../../config/db";
import { countryFor } from "../../config/countries";
import { firebaseAuth } from "../../config/firebase";
import { ValidationError } from "../../lib/errors";
import { ConflictError, NotFoundError } from "../../lib/errors";
import { getActiveCategory, validateAnswers } from "../categories/categories.service";
import type {
  createProfileSchema,
  updateProfileSchema,
  switchRoleSchema,
  upsertWorkerDetailsSchema,
  upsertHirerDetailsSchema,
  putWorkerCategoriesSchema,
  workerCategoriesSchema,
} from "./users.schemas";
import type { z } from "zod";

/** A worker's categories, headline trade first, with each category's label. */
export const workerDetailsInclude = {
  categories: {
    orderBy: { position: "asc" },
    include: { category: { select: { id: true, name: true, icon: true } } },
  },
} satisfies Prisma.WorkerDetailsInclude;

const profileInclude = {
  workerDetails: { include: workerDetailsInclude },
  hirerDetails: true,
} satisfies Prisma.ProfileInclude;

export async function createProfile(userId: string, input: z.infer<typeof createProfileSchema>) {
  const existing = await prisma.profile.findUnique({ where: { userId } });
  if (existing) {
    throw new ConflictError("Profile already exists for this user");
  }
  return prisma.profile.create({
    data: { userId, ...input },
    include: profileInclude,
  });
}

export async function getProfileByUserId(userId: string) {
  const profile = await prisma.profile.findUnique({ where: { userId }, include: profileInclude });
  if (!profile) throw new NotFoundError("Profile not found");
  return profile;
}

// FR-PRO-05: all profile fields editable anytime, reflected in search on next fetch.
export async function updateProfile(userId: string, input: z.infer<typeof updateProfileSchema>) {
  await getProfileByUserId(userId);
  return prisma.profile.update({ where: { userId }, data: input, include: profileInclude });
}

// FR-PRO-03: switches active_role without creating a duplicate account —
// both role-profiles (worker/hirer details) persist under the one Profile row.
export async function switchRole(userId: string, input: z.infer<typeof switchRoleSchema>) {
  await getProfileByUserId(userId);
  return prisma.profile.update({
    where: { userId },
    data: { activeRole: input.activeRole },
    include: profileInclude,
  });
}

/** Checks each category exists and its answers are valid, in list order. */
async function resolveCategories(input: z.infer<typeof workerCategoriesSchema>, currency: string) {
  return Promise.all(
    input.map(async (item, position) => {
      const category = await getActiveCategory(item.categoryId);
      return {
        categoryId: category.id,
        name: category.name,
        experienceLevel: item.experienceLevel,
        rate: item.rate ?? null,
        payType: item.payType ?? null,
        bio: item.bio ?? null,
        currency,
        answers: validateAnswers(category, item.answers),
        position,
      };
    }),
  );
}
type ResolvedCategory = Awaited<ReturnType<typeof resolveCategories>>[number];

/**
 * The single-profession columns older app versions (and search) still read
 * are kept as a mirror of the headline category.
 */
function legacyMirror(primary: ResolvedCategory) {
  return {
    profession: primary.name,
    experienceLevel: primary.experienceLevel,
    expectedRate: primary.rate,
    expectedPayType: primary.payType,
  };
}

/** Replaces the worker's whole category set (adds, edits, drops, reorders). */
async function replaceCategories(
  tx: Prisma.TransactionClient,
  workerDetailsId: string,
  categories: ResolvedCategory[],
) {
  await tx.workerCategory.deleteMany({
    where: { workerDetailsId, categoryId: { notIn: categories.map((c) => c.categoryId) } },
  });
  for (const { name: _name, ...data } of categories) {
    await tx.workerCategory.upsert({
      where: { workerDetailsId_categoryId: { workerDetailsId, categoryId: data.categoryId } },
      update: data,
      create: { workerDetailsId, ...data },
    });
  }
}

// FR-PRO-05: editable any time — a worker can switch or add trades whenever,
// re-entering that trade's experience, rate and answers.
export async function upsertWorkerDetails(
  userId: string,
  input: z.infer<typeof upsertWorkerDetailsSchema>,
) {
  const profile = await getProfileByUserId(userId);
  const { categories, ...fields } = input;
  const currency = countryFor(profile.countryCode).currency;
  const resolved = categories ? await resolveCategories(categories, currency) : null;
  const data = { ...fields, ...(resolved ? legacyMirror(resolved[0]!) : {}) };

  return prisma.$transaction(async (tx) => {
    const details = await tx.workerDetails.upsert({
      where: { profileId: profile.id },
      update: data,
      create: {
        profileId: profile.id,
        ...data,
        // The schema guarantees these when categories are absent.
        profession: data.profession!,
        experienceLevel: data.experienceLevel!,
      },
    });
    if (resolved) await replaceCategories(tx, details.id, resolved);
    return tx.workerDetails.findUniqueOrThrow({
      where: { id: details.id },
      include: workerDetailsInclude,
    });
  });
}

/** Change just the categories (and their per-category details). */
export async function putWorkerCategories(
  userId: string,
  input: z.infer<typeof putWorkerCategoriesSchema>,
) {
  const profile = await getProfileByUserId(userId);
  if (!profile.workerDetails) {
    throw new NotFoundError("Set up your worker profile first");
  }
  const workerDetailsId = profile.workerDetails.id;
  const resolved = await resolveCategories(input.categories, countryFor(profile.countryCode).currency);

  return prisma.$transaction(async (tx) => {
    await tx.workerDetails.update({ where: { id: workerDetailsId }, data: legacyMirror(resolved[0]!) });
    await replaceCategories(tx, workerDetailsId, resolved);
    return tx.workerDetails.findUniqueOrThrow({
      where: { id: workerDetailsId },
      include: workerDetailsInclude,
    });
  });
}

export async function upsertHirerDetails(
  userId: string,
  input: z.infer<typeof upsertHirerDetailsSchema>,
) {
  const profile = await getProfileByUserId(userId);
  return prisma.hirerDetails.upsert({
    where: { profileId: profile.id },
    update: input,
    create: { profileId: profile.id, ...input },
  });
}

/**
 * After the app verifies a phone number by SMS (Firebase phone auth on the
 * device, linked to this user's Firebase account), copy the verified number
 * onto the profile. The number is read from Firebase, never from the client.
 */
export async function confirmPhone(user: { id: string; firebaseUid: string }) {
  const record = await firebaseAuth.getUser(user.firebaseUid);
  if (!record.phoneNumber) {
    throw new ValidationError("No verified phone number on this account yet");
  }
  const profile = await getProfileByUserId(user.id);
  return prisma.profile.update({
    where: { id: profile.id },
    data: { phone: record.phoneNumber, phoneVerifiedAt: new Date() },
    include: profileInclude,
  });
}
