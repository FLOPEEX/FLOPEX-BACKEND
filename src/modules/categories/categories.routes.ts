import { Router } from "express";
import { asyncHandler } from "../../lib/asyncHandler";
import { listCategories } from "./categories.service";

const router = Router();

// Public: the app needs the list on the profile-setup screen and to label
// jobs. Each category carries the extra questions workers in it answer.
router.get(
  "/",
  asyncHandler(async (_req, res) => {
    res.set("Cache-Control", "public, max-age=300");
    res.json(await listCategories());
  }),
);

export default router;
