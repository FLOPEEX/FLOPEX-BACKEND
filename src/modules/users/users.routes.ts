import { Router } from "express";
import { authenticate } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { asyncHandler } from "../../lib/asyncHandler";
import * as controller from "./users.controller";
import {
  createProfileSchema,
  updateProfileSchema,
  switchRoleSchema,
  upsertWorkerDetailsSchema,
  upsertHirerDetailsSchema,
  putWorkerCategoriesSchema,
} from "./users.schemas";

const router = Router();
router.use(authenticate);

router.post("/profile", validate(createProfileSchema), asyncHandler(controller.postProfile));
router.get("/profile", asyncHandler(controller.getProfile));
router.patch("/profile", validate(updateProfileSchema), asyncHandler(controller.patchProfile));
router.post("/role", validate(switchRoleSchema), asyncHandler(controller.postRole));

// Account: delete everything (store requirement) / download my data (GDPR).
router.delete("/me", asyncHandler(controller.deleteMe));
router.get("/me/export", asyncHandler(controller.getExport));

// Copy the SMS-verified phone number from Firebase onto the profile.
router.post("/phone/confirm", asyncHandler(controller.postConfirmPhone));

router.put(
  "/worker-details",
  validate(upsertWorkerDetailsSchema),
  asyncHandler(controller.putWorkerDetails),
);
// Switch / add / edit trades any time without resending the whole profile.
router.put(
  "/worker-categories",
  validate(putWorkerCategoriesSchema),
  asyncHandler(controller.putWorkerCategories),
);
router.put(
  "/hirer-details",
  validate(upsertHirerDetailsSchema),
  asyncHandler(controller.putHirerDetails),
);

export default router;
