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
      };
    }
  }
}
