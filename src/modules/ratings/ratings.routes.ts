import { Router } from "express";
import { authenticate } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { asyncHandler } from "../../lib/asyncHandler";
import * as controller from "./ratings.controller";
import { createRatingSchema } from "./ratings.schemas";

// Mounted twice in app.ts:
//   - at /jobs/:jobId/ratings (mergeParams) for POST
//   - at /ratings for GET /ratings/me
const jobScopedRouter = Router({ mergeParams: true });
jobScopedRouter.use(authenticate);
jobScopedRouter.post("/", validate(createRatingSchema), asyncHandler(controller.postRating));

const selfRouter = Router();
selfRouter.use(authenticate);
selfRouter.get("/me", asyncHandler(controller.getMyRatings));

export { jobScopedRouter, selfRouter };
