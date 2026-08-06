import { prisma } from "../../config/db";
import { ConflictError, NotFoundError } from "../../lib/errors";
import type {
  createProfileSchema,
  updateProfileSchema,
  switchRoleSchema,
  upsertWorkerDetailsSchema,
  upsertHirerDetailsSchema,
} from "./users.schemas";
import type { z } from "zod";

const profileInclude = { workerDetails: true, hirerDetails: true } as const;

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

export async function upsertWorkerDetails(
  userId: string,
  input: z.infer<typeof upsertWorkerDetailsSchema>,
) {
  const profile = await getProfileByUserId(userId);
  return prisma.workerDetails.upsert({
    where: { profileId: profile.id },
    update: input,
    create: { profileId: profile.id, ...input },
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
