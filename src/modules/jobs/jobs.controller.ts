import type { Request, Response } from "express";
import type { z } from "zod";
import * as jobsService from "./jobs.service";
import type { listJobsQuerySchema } from "./jobs.schemas";

export async function postJob(req: Request, res: Response) {
  const job = await jobsService.createJobRequest(req.user!.id, req.body);
  res.status(201).json(job);
}

export async function postRespond(req: Request, res: Response) {
  const job = await jobsService.respondToJobRequest(req.params.id!, req.user!.id, req.body);
  res.json(job);
}

export async function postStart(req: Request, res: Response) {
  const job = await jobsService.startJob(req.params.id!, req.user!.id);
  res.json(job);
}

export async function postCancel(req: Request, res: Response) {
  const job = await jobsService.cancelJob(req.params.id!, req.user!.id, req.body);
  res.json(job);
}

export async function postConfirmCompletion(req: Request, res: Response) {
  const job = await jobsService.confirmCompletion(req.params.id!, req.user!.id);
  res.json(job);
}

export async function getJob(req: Request, res: Response) {
  const job = await jobsService.getJob(req.params.id!, req.user!.id);
  res.json(job);
}

export async function getJobs(req: Request, res: Response) {
  const query = req.query as unknown as z.infer<typeof listJobsQuerySchema>;
  const jobs = await jobsService.listJobs(req.user!.id, query);
  res.json({ jobs });
}
