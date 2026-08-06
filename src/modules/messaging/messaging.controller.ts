import type { Request, Response } from "express";
import type { z } from "zod";
import * as messagingService from "./messaging.service";
import type { listMessagesQuerySchema } from "./messaging.schemas";

export async function postMessage(req: Request, res: Response) {
  const message = await messagingService.sendMessage(req.params.jobId!, req.user!.id, req.body);
  res.status(201).json(message);
}

export async function getMessages(req: Request, res: Response) {
  const query = req.query as unknown as z.infer<typeof listMessagesQuerySchema>;
  const messages = await messagingService.listMessages(req.params.jobId!, req.user!.id, query);
  res.json({ messages });
}
