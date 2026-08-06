import { Router } from "express";
import { authenticate } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { asyncHandler } from "../../lib/asyncHandler";
import * as controller from "./notifications.controller";
import { listNotificationsQuerySchema, registerDeviceTokenSchema } from "./notifications.schemas";

const router = Router();
router.use(authenticate);

router.get(
  "/",
  validate(listNotificationsQuerySchema, "query"),
  asyncHandler(controller.getNotifications),
);
router.post("/:id/read", asyncHandler(controller.postMarkRead));
router.post(
  "/device-tokens",
  validate(registerDeviceTokenSchema),
  asyncHandler(controller.postDeviceToken),
);

export default router;
