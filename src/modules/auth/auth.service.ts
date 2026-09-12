import { prisma } from "../../config/db";
import { firebaseAuth } from "../../config/firebase";
import { env } from "../../config/env";
import { ConflictError, ForbiddenError, UnauthorizedError, ValidationError } from "../../lib/errors";
import type { z } from "zod";
import type { forgotPasswordSchema, loginSchema, signupSchema } from "./auth.schemas";

// The Admin SDK can create/inspect users but can't verify a password or mint a
// refresh token — that only exists on Firebase's Identity Toolkit REST API
// (the same one the client SDKs call under the hood), keyed by the public
// Web API key rather than the service account.
const IDENTITY_TOOLKIT_BASE = "https://identitytoolkit.googleapis.com/v1";
const SECURE_TOKEN_BASE = "https://securetoken.googleapis.com/v1";

interface SecureTokenResult {
  idToken: string;
  refreshToken: string;
  expiresIn: string;
  localId: string;
  email: string;
}

interface AuthTokens {
  idToken: string;
  refreshToken: string;
  expiresIn: string;
}

interface FirebaseErrorBody {
  error?: { message?: string };
}

interface SecureTokenRefreshResponse {
  id_token: string;
  refresh_token: string;
  expires_in: string;
}

function toTokens(data: SecureTokenResult): AuthTokens {
  return { idToken: data.idToken, refreshToken: data.refreshToken, expiresIn: data.expiresIn };
}

// Maps Identity Toolkit's flat error codes (some suffixed with " : detail",
// e.g. "WEAK_PASSWORD : Password should be at least 6 characters") onto the
// app's existing error taxonomy.
function mapFirebaseAuthError(rawCode: string): Error {
  const code = rawCode.split(" ")[0];
  switch (code) {
    case "EMAIL_EXISTS":
      return new ConflictError("An account with this email already exists");
    case "EMAIL_NOT_FOUND":
    case "INVALID_PASSWORD":
    case "INVALID_LOGIN_CREDENTIALS":
    case "INVALID_REFRESH_TOKEN":
    case "TOKEN_EXPIRED":
    case "USER_NOT_FOUND":
      return new UnauthorizedError("Invalid email or password");
    case "USER_DISABLED":
      return new ForbiddenError("This account has been disabled");
    case "WEAK_PASSWORD":
      return new ValidationError("Password must be at least 6 characters");
    case "INVALID_EMAIL":
      return new ValidationError("Invalid email address");
    case "CONFIGURATION_NOT_FOUND":
    case "OPERATION_NOT_ALLOWED":
      return new UnauthorizedError(
        "Email/Password sign-in is not enabled for this Firebase project (Authentication > Sign-in method)",
      );
    default:
      return new UnauthorizedError("Authentication request failed");
  }
}

async function identityToolkitRequest<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${IDENTITY_TOOLKIT_BASE}${path}?key=${env.FIREBASE_WEB_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as T & FirebaseErrorBody;
  if (!res.ok) {
    throw mapFirebaseAuthError(data.error?.message ?? "AUTH_REQUEST_FAILED");
  }
  return data;
}

// FR-AUTH-01/02/03: shared by signup/login here and by the `authenticate`
// middleware — sign-in IS registration, so every entry point upserts the same
// way (no separate registration form / duplicate-account risk).
export async function upsertUser(firebaseUid: string, email: string, authProvider: string) {
  return prisma.user.upsert({
    where: { firebaseUid },
    update: {},
    create: { firebaseUid, email, authProvider },
  });
}

export async function signUp(input: z.infer<typeof signupSchema>) {
  const data = await identityToolkitRequest<SecureTokenResult>("/accounts:signUp", {
    email: input.email,
    password: input.password,
    returnSecureToken: true,
  });
  const user = await upsertUser(data.localId, data.email, "password");
  return { tokens: toTokens(data), user };
}

export async function login(input: z.infer<typeof loginSchema>) {
  const data = await identityToolkitRequest<SecureTokenResult>("/accounts:signInWithPassword", {
    email: input.email,
    password: input.password,
    returnSecureToken: true,
  });
  const user = await upsertUser(data.localId, data.email, "password");
  return { tokens: toTokens(data), user };
}

export async function refreshIdToken(refreshToken: string): Promise<AuthTokens> {
  const res = await fetch(`${SECURE_TOKEN_BASE}/token?key=${env.FIREBASE_WEB_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refreshToken }),
  });
  const data = (await res.json()) as SecureTokenRefreshResponse & FirebaseErrorBody;
  if (!res.ok) {
    throw mapFirebaseAuthError(data.error?.message ?? "INVALID_REFRESH_TOKEN");
  }
  return { idToken: data.id_token, refreshToken: data.refresh_token, expiresIn: data.expires_in };
}

// Deliberately silent on whether the email exists (avoids account
// enumeration) — Firebase sends the reset email itself, free of charge.
export async function forgotPassword(input: z.infer<typeof forgotPasswordSchema>) {
  const res = await fetch(
    `${IDENTITY_TOOLKIT_BASE}/accounts:sendOobCode?key=${env.FIREBASE_WEB_API_KEY}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requestType: "PASSWORD_RESET", email: input.email }),
    },
  );
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as FirebaseErrorBody;
    const code: string = data.error?.message ?? "";
    if (!code.startsWith("EMAIL_NOT_FOUND")) {
      throw mapFirebaseAuthError(code || "AUTH_REQUEST_FAILED");
    }
  }
}

// Revokes every refresh token issued for this account, forcing re-login on
// all devices — the server-side half of "log out" for a token-based scheme
// where the client simply discards its copy of the token.
export async function logout(firebaseUid: string) {
  await firebaseAuth.revokeRefreshTokens(firebaseUid);
}
