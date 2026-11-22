import { prisma } from "../../config/db";
import { firebaseAuth } from "../../config/firebase";

/**
 * Permanently deletes an account: the Postgres user (profiles, locations,
 * messages, applications, notifications... cascade from users), the jobs and
 * ratings that reference them without a foreign key, and the Firebase login.
 * Used by DELETE /users/me (app stores require in-app deletion) and the
 * `npm run users -- delete` script.
 */
export async function deleteAccount(user: { id: string; firebaseUid: string }) {
  await prisma.$transaction([
    prisma.jobRequest.deleteMany({ where: { OR: [{ hirerId: user.id }, { workerId: user.id }] } }),
    prisma.rating.deleteMany({ where: { OR: [{ raterId: user.id }, { rateeId: user.id }] } }),
    prisma.user.delete({ where: { id: user.id } }),
  ]);
  // After the DB, so a Firebase hiccup can't leave an account that can log
  // in but has no data; a leftover Firebase login can sign up again cleanly.
  await firebaseAuth.deleteUser(user.firebaseUid).catch((err: { code?: string }) => {
    if (err.code !== "auth/user-not-found") throw err;
  });
}

/**
 * Everything Flopex stores about a user, as one JSON document (GDPR-style
 * "download my data").
 */
export async function exportAccount(userId: string) {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    include: {
      profile: { include: { workerDetails: { include: { categories: true } }, hirerDetails: true } },
      location: true,
      deviceTokens: { select: { platform: true, createdAt: true, lastSeenAt: true } },
      notifications: true,
      sentMessages: true,
      reportsFiled: true,
      jobApplications: true,
    },
  });
  const [jobs, ratingsGiven, ratingsReceived] = await Promise.all([
    prisma.jobRequest.findMany({
      where: { OR: [{ hirerId: userId }, { workerId: userId }] },
      include: { statusEvents: true },
    }),
    prisma.rating.findMany({ where: { raterId: userId } }),
    prisma.rating.findMany({ where: { rateeId: userId } }),
  ]);

  const { firebaseUid: _uid, ...account } = user;
  return { exportedAt: new Date().toISOString(), account, jobs, ratingsGiven, ratingsReceived };
}
