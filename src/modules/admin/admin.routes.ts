import { Router } from "express";
import { authenticate } from "../../middleware/auth";
import { requireAdmin } from "../../middleware/requireAdmin";
import { validate } from "../../middleware/validate";
import { asyncHandler } from "../../lib/asyncHandler";
import * as controller from "./admin.controller";
import { createReportSchema } from "./admin.schemas";

const router = Router();
router.use(authenticate);

// FR-ADM-01: any authenticated user can file a report.
router.post("/reports", validate(createReportSchema), asyncHandler(controller.postReport));

// FR-ADM-02/03: everything below is admin-only.
router.use(requireAdmin);
router.get("/reports", asyncHandler(controller.getReports));
router.get("/users", asyncHandler(controller.getUsers));
router.post("/users/:userId/suspend", asyncHandler(controller.postSuspend));
router.post("/users/:userId/unsuspend", asyncHandler(controller.postUnsuspend));

export default router;
