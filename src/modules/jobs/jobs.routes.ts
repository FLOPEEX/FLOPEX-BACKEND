import { Router } from "express";
import { authenticate } from "../../middleware/auth";
import { requireVerifiedEmail } from "../../middleware/requireVerifiedEmail";
import { validate } from "../../middleware/validate";
import { asyncHandler } from "../../lib/asyncHandler";
import * as controller from "./jobs.controller";
import {
  applyToJobSchema,
  cancelJobSchema,
  createJobRequestSchema,
  listJobsQuerySchema,
  respondToJobSchema,
} from "./jobs.schemas";

const router = Router();
router.use(authenticate);

router.post("/", requireVerifiedEmail, validate(createJobRequestSchema), asyncHandler(controller.postJob));
router.get("/", validate(listJobsQuerySchema, "query"), asyncHandler(controller.getJobs));
// Registered before /:id so "applications" is never read as a job id.
router.get("/applications/mine", asyncHandler(controller.getMyApplications));
router.get("/:id", asyncHandler(controller.getJob));

router.post(
  "/:id/respond",
  validate(respondToJobSchema),
  asyncHandler(controller.postRespond),
);
router.post("/:id/start", asyncHandler(controller.postStart));
router.post("/:id/cancel", validate(cancelJobSchema), asyncHandler(controller.postCancel));
router.post("/:id/confirm-completion", asyncHandler(controller.postConfirmCompletion));

// Open jobs: workers apply, the client picks one applicant.
router.post("/:id/apply", requireVerifiedEmail, validate(applyToJobSchema), asyncHandler(controller.postApply));
router.delete("/:id/apply", asyncHandler(controller.deleteApply));
router.get("/:id/applications", asyncHandler(controller.getApplications));
router.post(
  "/:id/applications/:applicationId/select",
  asyncHandler(controller.postSelectApplicant),
);

export default router;
