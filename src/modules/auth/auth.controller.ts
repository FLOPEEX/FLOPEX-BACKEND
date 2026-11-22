import type { Request, Response } from "express";
import { prisma } from "../../config/db";
import { countryFor } from "../../config/countries";
import * as authService from "./auth.service";
import { workerDetailsInclude } from "../users/users.service";

interface SessionUser {
  id: string;
  email: string;
  isAdmin: boolean;
  termsVersion: string | null;
}

function serializeUser(user: SessionUser, emailVerified: boolean) {
  return {
    id: user.id,
    email: user.email,
    isAdmin: user.isAdmin,
    emailVerified,
    // True when they still need to accept the current Terms/Privacy Policy.
    needsTermsAcceptance: user.termsVersion !== authService.TERMS_VERSION,
  };
}

export async function getMe(req: Request, res: Response) {
  const [user, profile] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } }),
    prisma.profile.findUnique({
      where: { userId: req.user!.id },
      include: { workerDetails: { include: workerDetailsInclude }, hirerDetails: true },
    }),
  ]);

  res.json({
    ...serializeUser(user, req.user!.emailVerified),
    authProvider: user.authProvider,
    profile: profile && { ...profile, country: countryFor(profile.countryCode) },
  });
}

export async function signup(req: Request, res: Response) {
  const { tokens, user, emailVerified } = await authService.signUp(req.body);
  res.status(201).json({ ...tokens, user: serializeUser(user, emailVerified) });
}

export async function login(req: Request, res: Response) {
  const { tokens, user, emailVerified } = await authService.login(req.body);
  res.json({ ...tokens, user: serializeUser(user, emailVerified) });
}

export async function google(req: Request, res: Response) {
  const { tokens, user, emailVerified, displayName } = await authService.signInWithGoogle(req.body);
  res.json({ ...tokens, user: serializeUser(user, emailVerified), displayName: displayName ?? null });
}

export async function apple(req: Request, res: Response) {
  const { tokens, user, emailVerified, displayName } = await authService.signInWithApple(req.body);
  res.json({ ...tokens, user: serializeUser(user, emailVerified), displayName: displayName ?? null });
}

export async function refreshToken(req: Request, res: Response) {
  const tokens = await authService.refreshIdToken(req.body.refreshToken);
  res.json(tokens);
}

export async function forgotPassword(req: Request, res: Response) {
  await authService.forgotPassword(req.body);
  res.json({ message: "If an account exists for this email, a password reset link has been sent." });
}

export async function sendVerificationEmail(req: Request, res: Response) {
  if (req.user!.emailVerified) {
    res.json({ message: "Your email is already verified." });
    return;
  }
  await authService.sendVerificationEmail(req.user!.idToken);
  res.json({ message: `Verification link sent to ${req.user!.email}.` });
}

export async function acceptTerms(req: Request, res: Response) {
  const user = await authService.acceptTerms(req.user!.id);
  res.json(serializeUser(user, req.user!.emailVerified));
}

export async function firebaseToken(req: Request, res: Response) {
  res.json({ customToken: await authService.createFirebaseCustomToken(req.user!.firebaseUid) });
}

export async function logout(req: Request, res: Response) {
  await authService.logout(req.user!);
  res.status(204).send();
}
