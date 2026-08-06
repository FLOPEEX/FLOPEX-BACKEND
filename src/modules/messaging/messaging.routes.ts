import { Router } from "express";
import { authenticate } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { asyncHandler } from "../../lib/asyncHandler";
import * as controller from "./messaging.controller";
import { listMessagesQuerySchema, sendMessageSchema } from "./messaging.schemas";

// Mounted at /jobs/:jobId/messages (mergeParams) in app.ts.
const router = Router({ mergeParams: true });
router.use(authenticate);

router.post("/", validate(sendMessageSchema), asyncHandler(controller.postMessage));
router.get("/", validate(listMessagesQuerySchema, "query"), asyncHandler(controller.getMessages));

export default router;
