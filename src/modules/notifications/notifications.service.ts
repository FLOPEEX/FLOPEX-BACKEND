import type { DevicePlatform, NotificationType, Prisma } from "@prisma/client";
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

  await sendPushBestEffort([userId], type, payload);

  return notification;
}

/** The same notification to many users at once (e.g. a new-job alert). */
export async function notifyUsers(
  userIds: string[],
  type: NotificationType,
  payload: Prisma.InputJsonValue,
) {
  if (userIds.length === 0) return;
  await prisma.notification.createMany({
    data: userIds.map((userId) => ({ userId, type, payload })),
  });
  await sendPushBestEffort(userIds, type, payload);
}

type PayloadMap = Record<string, unknown>;

const STATUS_TEXT: Record<string, string> = {
  ACCEPTED: "Your job request was accepted",
  REJECTED: "Your job request was declined",
  COUNTERED: "You received a counter-offer",
  IN_PROGRESS: "Your job has started",
  COMPLETED: "A job was marked complete",
  CANCELLED: "A job was cancelled",
};

/**
 * What the phone shows. Without a `notification` block FCM delivers a
 * data-only message, which Android never displays unless the app handles
 * it itself — so every push carries a title and body.
 */
function pushText(type: NotificationType, payload: PayloadMap): { title: string; body: string } {
  switch (type) {
    case "NEW_JOB_NEARBY": {
      const category = typeof payload.categoryName === "string" ? payload.categoryName : "A";
      const parts = [payload.priceText, payload.locationLabel].filter((p) => typeof p === "string" && p);
      return {
        title: `New ${category} job near you`,
        body: parts.length > 0 ? parts.join(" · ") : "Tap to see the details and apply.",
      };
    }
    case "NEW_REQUEST":
      return { title: "New job request", body: "A client sent you a job request. Tap to respond." };
    case "NEW_APPLICATION":
      return { title: "New applicant", body: "A worker applied to your job." };
    case "NEW_MESSAGE":
      return { title: "New message", body: "You have a new message about a job." };
    case "RATING_RECEIVED":
      return {
        title: "You were rated",
        body: typeof payload.stars === "number" ? `You received a ${payload.stars}★ rating.` : "You received a rating.",
      };
    case "ACCOUNT_SUSPENDED":
      return { title: "Account suspended", body: "Your Flopex account has been suspended." };
    case "STATUS_CHANGE":
      if (payload.applicationStatus === "REJECTED") {
        return { title: "Application update", body: "The client chose another worker for this job." };
      }
      if (payload.applicationStatus === "SELECTED") {
        return { title: "You got the job!", body: "The client selected you. Tap to see the details." };
      }
      return {
        title: "Job update",
        body: STATUS_TEXT[String(payload.status)] ?? "One of your jobs was updated.",
      };
  }
}

// FR-NOT-02: push via FCM to Android and iOS (iOS needs an APNs key uploaded
// in Firebase > Project settings > Cloud Messaging). Failures here never affect the
// in-app notification records already persisted.
async function sendPushBestEffort(
  userIds: string[],
  type: NotificationType,
  payload: Prisma.InputJsonValue,
) {
  const tokens = await prisma.deviceToken.findMany({
    where: { userId: { in: userIds } },
    select: { id: true, fcmToken: true },
  });
  if (tokens.length === 0) return;

  const fields = payload && typeof payload === "object" && !Array.isArray(payload) ? (payload as PayloadMap) : {};
  const notification = pushText(type, fields);

  try {
    const staleTokenIds: string[] = [];
    // FCM caps a multicast at 500 tokens.
    for (let i = 0; i < tokens.length; i += 500) {
      const chunk = tokens.slice(i, i + 500);
      const response = await getMessaging().sendEachForMulticast({
        tokens: chunk.map((t) => t.fcmToken),
        notification,
        data: { type, payload: JSON.stringify(payload) },
        android: { priority: "high" },
        // iOS (APNs via FCM): play the default sound like Android does.
        apns: { payload: { aps: { sound: "default" } } },
      });
      response.responses.forEach((r, j) => {
        if (!r.success && r.error?.code === "messaging/registration-token-not-registered") {
          staleTokenIds.push(chunk[j]!.id);
        }
      });
    }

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

export async function registerDeviceToken(userId: string, fcmToken: string, platform: DevicePlatform = "ANDROID") {
  return prisma.deviceToken.upsert({
    where: { fcmToken },
    update: { userId, platform },
    create: { userId, fcmToken, platform },
  });
}
