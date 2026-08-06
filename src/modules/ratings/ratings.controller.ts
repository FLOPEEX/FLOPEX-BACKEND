import type { Request, Response } from "express";
import * as ratingsService from "./ratings.service";

export async function postRating(req: Request, res: Response) {
  const rating = await ratingsService.createRating(req.params.jobId!, req.user!.id, req.body);
  res.status(201).json(rating);
}

export async function getMyRatings(req: Request, res: Response) {
  const ratings = await ratingsService.listRatingsForUser(req.user!.id);
  res.json({ ratings });
}
