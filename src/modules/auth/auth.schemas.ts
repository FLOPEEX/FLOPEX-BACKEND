import { z } from "zod";

// FR-AUTH-02: min 8-character validation (client-side per the FRD, enforced
// again here since this endpoint lets any client bypass that).
export const signupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1, "Password is required"),
});

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(1, "refreshToken is required"),
});

export const forgotPasswordSchema = z.object({
  email: z.string().email(),
});
