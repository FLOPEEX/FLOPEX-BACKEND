import type { Request, Response } from "express";
import type { z } from "zod";
import * as notificationsService from "./notifications.service";
import type { listNotificationsQuerySchema } from "./notifications.schemas";

export async function getNotifications(req: Request, res: Response) {
  const query = req.query as unknown as z.infer<typeof listNotificationsQuerySchema>;
  const notifications = await notificationsService.listNotifications(
    req.user!.id,
    query.unreadOnly,
  );
  res.json({ notifications });
}

export async function postMarkRead(req: Request, res: Response) {
  await notificationsService.markNotificationRead(req.user!.id, req.params.id!);
  res.status(204).send();
}

export async function postDeviceToken(req: Request, res: Response) {
  const token = await notificationsService.registerDeviceToken(req.user!.id, req.body.fcmToken, req.body.platform);
  res.status(201).json(token);
}
