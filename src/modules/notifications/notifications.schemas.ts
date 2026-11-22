import { z } from "zod";

export const listNotificationsQuerySchema = z.object({
  unreadOnly: z.coerce.boolean().default(false),
});

export const registerDeviceTokenSchema = z.object({
  fcmToken: z.string().trim().min(1),
  // Older Android-only app versions don't send this.
  platform: z.enum(["ANDROID", "IOS"]).default("ANDROID"),
});
