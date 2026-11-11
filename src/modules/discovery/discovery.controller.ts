import type { Request, Response } from "express";
import type { z } from "zod";
import * as discoveryService from "./discovery.service";
import type { nearbyClientsQuerySchema, nearbyWorkersQuerySchema } from "./discovery.schemas";

export async function putLocation(req: Request, res: Response) {
  const location = await discoveryService.upsertLocation(req.user!.id, req.body);
  res.json(location);
}

// FR-DIS-01/02: same query backs both map and list views — the client
// toggles presentation only, no re-query needed.
export async function getNearbyWorkers(req: Request, res: Response) {
  const query = req.query as unknown as z.infer<typeof nearbyWorkersQuerySchema>;
  const workers = await discoveryService.findNearbyWorkers(query);
  res.json({ workers });
}

// Worker-side map: clients near the worker, each pin carrying the open
// request they sent this worker (if any). Same map+list
// contract as /workers, with hirer coordinates approximated server-side.
export async function getNearbyClients(req: Request, res: Response) {
  const query = req.query as unknown as z.infer<typeof nearbyClientsQuerySchema>;
  const clients = await discoveryService.findNearbyClients(req.user!.id, query);
  res.json({ clients });
}
