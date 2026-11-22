import { Router } from "express";
import { COUNTRIES } from "../../config/countries";

const router = Router();

// Public: the country picker at sign-up, plus each country's currency, phone
// prefix, distance unit and fallback map centre.
router.get("/", (_req, res) => {
  res.set("Cache-Control", "public, max-age=3600");
  res.json(COUNTRIES);
});

export default router;
