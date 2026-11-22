import type { Request, Response } from "express";
import * as usersService from "./users.service";
import { deleteAccount, exportAccount } from "./account.service";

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

export async function postConfirmPhone(req: Request, res: Response) {
  res.json(await usersService.confirmPhone(req.user!));
}

// App stores require in-app account deletion. Irreversible.
export async function deleteMe(req: Request, res: Response) {
  await deleteAccount(req.user!);
  res.status(204).send();
}

export async function getExport(req: Request, res: Response) {
  res.set("Content-Disposition", 'attachment; filename="flopex-data.json"');
  res.json(await exportAccount(req.user!.id));
}
