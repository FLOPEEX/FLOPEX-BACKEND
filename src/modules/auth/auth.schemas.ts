import { z } from "zod";

const email = z.string().trim().toLowerCase().email("Enter a valid email address");

// FR-AUTH-02: enforced here as well as in the app, since any client can call
// this endpoint directly. Firebase itself only requires 6 characters.
const newPassword = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password is too long")
  .regex(/[A-Za-z]/, "Password must include a letter")
  .regex(/[0-9]/, "Password must include a number");

export const signupSchema = z.object({
  email,
  password: newPassword,
  // The app requires the Terms/Privacy checkbox; older app versions don't
  // send this, and are asked to accept on their next sign-in instead.
  acceptTerms: z.boolean().optional(),
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Password is required"),
});

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(1, "refreshToken is required"),
});

export const forgotPasswordSchema = z.object({ email });

/** Google: the ID token from google_sign_in on the device. */
export const googleSignInSchema = z.object({
  idToken: z.string().min(1),
  acceptTerms: z.boolean().optional(),
});

/** Apple: the identity token plus the raw nonce its hash was signed with. */
export const appleSignInSchema = z.object({
  idToken: z.string().min(1),
  rawNonce: z.string().min(1).optional(),
  // Apple only shares the name on the very first sign-in.
  name: z.string().trim().max(120).optional(),
  acceptTerms: z.boolean().optional(),
});
