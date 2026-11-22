import type { Request, Response } from "express";
import * as usersService from "./users.service";

export async function postProfile(req: Request, res: Response) {
  const profile = await usersService.createProfile(req.user!.id, req.body);
  res.status(201).json(profile);
}

export async function getProfile(req: Request, res: Response) {
  const profile = await usersService.getProfileByUserId(req.user!.id);
  res.json(profile);
}

export async function patchProfile(req: Request, res: Response) {
  const profile = await usersService.updateProfile(req.user!.id, req.body);
  res.json(profile);
}

export async function postRole(req: Request, res: Response) {
  const profile = await usersService.switchRole(req.user!.id, req.body);
  res.json(profile);
}

export async function putWorkerDetails(req: Request, res: Response) {
  const details = await usersService.upsertWorkerDetails(req.user!.id, req.body);
  res.json(details);
}

export async function putWorkerCategories(req: Request, res: Response) {
  const details = await usersService.putWorkerCategories(req.user!.id, req.body);
  res.json(details);
}

export async function putHirerDetails(req: Request, res: Response) {
  const details = await usersService.upsertHirerDetails(req.user!.id, req.body);
  res.json(details);
}
