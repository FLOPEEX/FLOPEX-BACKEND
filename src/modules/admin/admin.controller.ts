import type { Request, Response } from "express";
import * as adminService from "./admin.service";

export async function postReport(req: Request, res: Response) {
  const report = await adminService.createReport(req.user!.id, req.body);
  res.status(201).json(report);
}

export async function getReports(_req: Request, res: Response) {
  const reports = await adminService.listReports();
  res.json({ reports });
}

export async function postSuspend(req: Request, res: Response) {
  const user = await adminService.suspendUser(req.params.userId!);
  res.json(user);
}

export async function postUnsuspend(req: Request, res: Response) {
  const user = await adminService.unsuspendUser(req.params.userId!);
  res.json(user);
}

export async function getUsers(_req: Request, res: Response) {
  const users = await adminService.listUsers();
  res.json({ users });
}
