import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import { env } from "./config/env";
import { prisma } from "./config/db";
import { errorHandler } from "./middleware/errorHandler";
import { NotFoundError } from "./lib/errors";
import openapiDocument from "./docs/openapi.json";

import authRoutes from "./modules/auth/auth.routes";
import usersRoutes from "./modules/users/users.routes";
import discoveryRoutes from "./modules/discovery/discovery.routes";
import jobsRoutes from "./modules/jobs/jobs.routes";
import { jobScopedRouter as jobRatingsRoutes, selfRouter as ratingsSelfRoutes } from "./modules/ratings/ratings.routes";
import messagingRoutes from "./modules/messaging/messaging.routes";
import notificationsRoutes from "./modules/notifications/notifications.routes";
import adminRoutes from "./modules/admin/admin.routes";
import categoriesRoutes from "./modules/categories/categories.routes";
import countriesRoutes from "./modules/countries/countries.routes";
import legalRoutes from "./modules/legal/legal.routes";

export const app = express();

// Behind Vercel's / Render's proxy: use the real client IP from
// X-Forwarded-For (one hop) so rate limits apply per user, not per proxy.
app.set("trust proxy", 1);

// CSP disabled: this is a JSON API, not browser-rendered content, except for
// the /docs Swagger UI page below, which needs inline scripts/styles that
// helmet's default CSP would otherwise block.
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: env.CORS_ORIGINS }));
app.use(express.json());
app.use(morgan(env.NODE_ENV === "development" ? "dev" : "combined"));

app.get("/health", (_req, res) => res.json({ status: "ok" }));

// Hit daily by the Vercel cron in vercel.json: one trivial query so the
// free-tier Supabase project never looks idle and gets auto-paused (it pauses
// after ~7 days without activity). Remove the cron once on Supabase Pro.
app.get("/health/db", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: "ok", db: "ok" });
  } catch {
    res.status(503).json({ status: "error", db: "unreachable" });
  }
});

app.get("/docs/openapi.json", (_req, res) => res.json(openapiDocument));

// Hand-rolled instead of swagger-ui-express: that package serves its JS/CSS
// from files inside node_modules/swagger-ui-dist via express.static(), which
// Vercel's serverless function bundler doesn't reliably trace/include —
// resulting in a blank page in production. Loading the same assets from a
// CDN sidesteps the whole class of bug (no local filesystem dependency at
// all), and works identically in dev, on Render, and on Vercel.
app.get("/docs", (_req, res) => {
  res.type("html").send(`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Flopex API Docs</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
  <script>
    window.onload = () => {
      window.ui = SwaggerUIBundle({
        url: "/docs/openapi.json",
        dom_id: "#swagger-ui",
      });
    };
  </script>
</body>
</html>`);
});

app.use("/auth", authRoutes);
app.use("/categories", categoriesRoutes);
app.use("/countries", countriesRoutes);
app.use("/legal", legalRoutes);
app.use("/users", usersRoutes);
app.use("/discovery", discoveryRoutes);
app.use("/jobs", jobsRoutes);
app.use("/jobs/:jobId/ratings", jobRatingsRoutes);
app.use("/jobs/:jobId/messages", messagingRoutes);
app.use("/ratings", ratingsSelfRoutes);
app.use("/notifications", notificationsRoutes);
app.use("/admin", adminRoutes);

app.use((_req, _res, next) => next(new NotFoundError("Route not found")));
app.use(errorHandler);
