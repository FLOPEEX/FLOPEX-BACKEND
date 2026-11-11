import { Router } from "express";
import { authenticate } from "../../middleware/auth";
import { validate } from "../../middleware/validate";
import { asyncHandler } from "../../lib/asyncHandler";
import * as controller from "./discovery.controller";
import {
  nearbyClientsQuerySchema,
  nearbyWorkersQuerySchema,
  upsertLocationSchema,
} from "./discovery.schemas";

const router = Router();
router.use(authenticate);

router.put("/location", validate(upsertLocationSchema), asyncHandler(controller.putLocation));
router.get(
  "/workers",
  validate(nearbyWorkersQuerySchema, "query"),
  asyncHandler(controller.getNearbyWorkers),
);

router.get(
  "/clients",
  validate(nearbyClientsQuerySchema, "query"),
  asyncHandler(controller.getNearbyClients),
);

export default router;
