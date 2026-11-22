import "express";

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        firebaseUid: string;
        email: string;
        isAdmin: boolean;
        isSuspended: boolean;
        emailVerified: boolean;
        /** The raw Firebase ID token, for calls made on the user's behalf. */
        idToken: string;
      };
    }
  }
}
