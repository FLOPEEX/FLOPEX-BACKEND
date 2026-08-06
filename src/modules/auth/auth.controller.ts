import type { Request, Response } from "express";
import { prisma } from "../../config/db";

export async function getMe(req: Request, res: Response) {
  const profile = await prisma.profile.findUnique({
    where: { userId: req.user!.id },
    include: { workerDetails: true, hirerDetails: true },
  });

  res.json({
    id: req.user!.id,
    email: req.user!.email,
    isAdmin: req.user!.isAdmin,
    profile,
  });
}
