import type { NotificationType, Prisma } from "@prisma/client";
import { getMessaging } from "firebase-admin/messaging";
import { prisma } from "../../config/db";

// FR-NOT-01: persists every event to the notification center regardless of
// whether push succeeds — push (FR-NOT-02) is best-effort on top of that.
export async function notifyUser(
  userId: string,
  type: NotificationType,
  payload: Prisma.InputJsonValue,
) {
  const notification = await prisma.notification.create({
    data: { userId, type, payload },
  });

  await sendPushBestEffort(userId, type, payload);

  return notification;
}

// FR-NOT-02: Android push via FCM only (iOS/APNs deferred to Phase 2 —
// see docs/flopex-prd-frd.md Section 6). Failures here never affect the
// in-app notification record already persisted above.
async function sendPushBestEffort(
  userId: string,
  type: NotificationType,
  payload: Prisma.InputJsonValue,
) {
  const tokens = await prisma.deviceToken.findMany({
    where: { userId },
    select: { id: true, fcmToken: true },
  });
  if (tokens.length === 0) return;

  try {
    const response = await getMessaging().sendEachForMulticast({
      tokens: tokens.map((t) => t.fcmToken),
      data: { type, payload: JSON.stringify(payload) },
    });

    const staleTokenIds = response.responses
      .map((r, i) =>
        !r.success && r.error?.code === "messaging/registration-token-not-registered"
          ? tokens[i]!.id
          : null,
      )
      .filter((id): id is string => id !== null);

    if (staleTokenIds.length > 0) {
      await prisma.deviceToken.deleteMany({ where: { id: { in: staleTokenIds } } });
    }
  } catch (err) {
    console.error("FCM push failed (non-fatal):", err);
  }
}

export async function listNotifications(userId: string, unreadOnly: boolean) {
  return prisma.notification.findMany({
    where: { userId, ...(unreadOnly ? { read: false } : {}) },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
}

export async function markNotificationRead(userId: string, notificationId: string) {
  return prisma.notification.updateMany({
    where: { id: notificationId, userId },
    data: { read: true },
  });
}

export async function registerDeviceToken(userId: string, fcmToken: string) {
  return prisma.deviceToken.upsert({
    where: { fcmToken },
    update: { userId },
    create: { userId, fcmToken },
  });
}
