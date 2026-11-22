import { prisma } from "../../config/db";
import { firebaseAuth } from "../../config/firebase";
import { env } from "../../config/env";
import { AppError, ConflictError, ForbiddenError, UnauthorizedError, ValidationError } from "../../lib/errors";
import type { z } from "zod";
import type {
  appleSignInSchema,
  forgotPasswordSchema,
  googleSignInSchema,
  loginSchema,
  signupSchema,
} from "./auth.schemas";

/** Bump when the Terms or Privacy Policy change materially; users re-accept. */
export const TERMS_VERSION = "2026-11-22";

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

interface IdpResult extends SecureTokenResult {
  emailVerified?: boolean;
  displayName?: string;
  // Set when the email already belongs to an account with a different
  // sign-in method that Firebase won't link automatically.
  needConfirmation?: boolean;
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
      return new ConflictError("This email already has an account. Log in instead.");
    case "TOO_MANY_ATTEMPTS_TRY_LATER":
      return new AppError(429, "Too many attempts. Wait a few minutes and try again.", "TOO_MANY_REQUESTS");
    case "INVALID_IDP_RESPONSE":
    case "INVALID_ID_TOKEN":
      return new UnauthorizedError("That sign-in didn't work. Please try again.");
    case "EMAIL_NOT_FOUND":
    case "INVALID_PASSWORD":
    case "INVALID_LOGIN_CREDENTIALS":
      return new UnauthorizedError("Wrong email or password");
    case "INVALID_REFRESH_TOKEN":
    case "TOKEN_EXPIRED":
    case "USER_NOT_FOUND":
      return new UnauthorizedError("Your session has ended. Please log in again.");
    case "USER_DISABLED":
      return new ForbiddenError("This account has been disabled");
    case "WEAK_PASSWORD":
      return new ValidationError("Choose a stronger password: at least 8 characters with a letter and a number");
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
  try {
    return await prisma.user.upsert({
      where: { firebaseUid },
      update: {},
      create: { firebaseUid, email, authProvider },
    });
  } catch (err) {
    // Same email, different Firebase account (e.g. a Google login for an
    // email that signed up with a password and wasn't linked).
    if ((err as { code?: string }).code === "P2002") {
      throw new ConflictError("This email already has an account. Log in the way you signed up.");
    }
    throw err;
  }
}

/** Records Terms/Privacy acceptance at the current version. */
export async function acceptTerms(userId: string) {
  return prisma.user.update({
    where: { id: userId },
    data: { termsAcceptedAt: new Date(), termsVersion: TERMS_VERSION },
  });
}

/** Sends Firebase's "verify your email" link to the signed-in user. */
export async function sendVerificationEmail(idToken: string) {
  await identityToolkitRequest("/accounts:sendOobCode", { requestType: "VERIFY_EMAIL", idToken });
}

export async function signUp(input: z.infer<typeof signupSchema>) {
  const data = await identityToolkitRequest<SecureTokenResult>("/accounts:signUp", {
    email: input.email,
    password: input.password,
    returnSecureToken: true,
  });
  let user = await upsertUser(data.localId, data.email, "password");
  if (input.acceptTerms) user = await acceptTerms(user.id);
  // Best-effort: they can resend from the app if this one gets lost.
  await sendVerificationEmail(data.idToken).catch((err) =>
    console.error("Verification email failed (non-fatal):", err),
  );
  return { tokens: toTokens(data), user, emailVerified: false };
}

/**
 * Google / Apple: exchanges the provider's ID token for Firebase tokens via
 * signInWithIdp. First sign-in creates the account; the email is already
 * verified by the provider.
 */
async function signInWithIdp(
  providerId: "google.com" | "apple.com",
  idToken: string,
  options: { rawNonce?: string; acceptTerms?: boolean } = {},
) {
  const postBody = new URLSearchParams({ id_token: idToken, providerId });
  if (options.rawNonce) postBody.set("nonce", options.rawNonce);

  const data = await identityToolkitRequest<IdpResult>("/accounts:signInWithIdp", {
    postBody: postBody.toString(),
    requestUri: "http://localhost",
    returnSecureToken: true,
    returnIdpCredential: true,
  });
  if (data.needConfirmation || !data.idToken) {
    throw new ConflictError("This email already has an account with a password. Log in with your password instead.");
  }
  if (!data.email) {
    throw new ValidationError("Your account didn't share an email address, which Flopex needs.");
  }
  let user = await upsertUser(data.localId, data.email.toLowerCase(), providerId);
  if (options.acceptTerms) user = await acceptTerms(user.id);
  return { tokens: toTokens(data), user, emailVerified: data.emailVerified ?? true, displayName: data.displayName };
}

export function signInWithGoogle(input: z.infer<typeof googleSignInSchema>) {
  return signInWithIdp("google.com", input.idToken, { acceptTerms: input.acceptTerms });
}

export async function signInWithApple(input: z.infer<typeof appleSignInSchema>) {
  const result = await signInWithIdp("apple.com", input.idToken, {
    rawNonce: input.rawNonce,
    acceptTerms: input.acceptTerms,
  });
  return { ...result, displayName: result.displayName ?? input.name };
}

/**
 * A Firebase custom token, so the app can sign in to the Firebase client SDK
 * as this user and run phone-number verification (SMS) on the device.
 */
export function createFirebaseCustomToken(firebaseUid: string) {
  return firebaseAuth.createCustomToken(firebaseUid);
}

export async function login(input: z.infer<typeof loginSchema>) {
  const data = await identityToolkitRequest<SecureTokenResult & { emailVerified?: boolean }>(
    "/accounts:signInWithPassword",
    { email: input.email, password: input.password, returnSecureToken: true },
  );
  const user = await upsertUser(data.localId, data.email, "password");
  // signInWithPassword doesn't say whether the email is verified; the
  // token's claim does.
  const decoded = await firebaseAuth.verifyIdToken(data.idToken);
  return { tokens: toTokens(data), user, emailVerified: decoded.email_verified === true };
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
export async function logout(user: { id: string; firebaseUid: string }) {
  await firebaseAuth.revokeRefreshTokens(user.firebaseUid);
  // Also end ID tokens already handed out (otherwise valid for up to an
  // hour) — `authenticate` rejects tokens issued before this second.
  await prisma.user.update({
    where: { id: user.id },
    data: { sessionsRevokedAt: new Date(Math.floor(Date.now() / 1000) * 1000) },
  });
}
