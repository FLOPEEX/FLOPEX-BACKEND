import type { Request, Response } from "express";
import { prisma } from "../../config/db";
import * as authService from "./auth.service";
import { workerDetailsInclude } from "../users/users.service";

function serializeUser(user: { id: string; email: string; isAdmin: boolean }) {
  return { id: user.id, email: user.email, isAdmin: user.isAdmin };
}

export async function getMe(req: Request, res: Response) {
  const profile = await prisma.profile.findUnique({
    where: { userId: req.user!.id },
    include: { workerDetails: { include: workerDetailsInclude }, hirerDetails: true },
  });

  res.json({
    id: req.user!.id,
    email: req.user!.email,
    isAdmin: req.user!.isAdmin,
    profile,
  });
}

export async function signup(req: Request, res: Response) {
  const { tokens, user } = await authService.signUp(req.body);
  res.status(201).json({ ...tokens, user: serializeUser(user) });
}

export async function login(req: Request, res: Response) {
  const { tokens, user } = await authService.login(req.body);
  res.json({ ...tokens, user: serializeUser(user) });
}

export async function refreshToken(req: Request, res: Response) {
  const tokens = await authService.refreshIdToken(req.body.refreshToken);
  res.json(tokens);
}

export async function forgotPassword(req: Request, res: Response) {
  await authService.forgotPassword(req.body);
  res.json({ message: "If an account exists for this email, a password reset link has been sent." });
}

export async function logout(req: Request, res: Response) {
  await authService.logout(req.user!.firebaseUid);
  res.status(204).send();
}
