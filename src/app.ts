import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import swaggerUi from "swagger-ui-express";
import { env } from "./config/env";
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

export const app = express();

// CSP disabled: this is a JSON API, not browser-rendered content, except for
// the /docs Swagger UI page below, which needs inline scripts/styles that
// helmet's default CSP would otherwise block.
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: env.CORS_ORIGINS }));
app.use(express.json());
app.use(morgan(env.NODE_ENV === "development" ? "dev" : "combined"));

app.get("/health", (_req, res) => res.json({ status: "ok" }));

app.get("/docs/openapi.json", (_req, res) => res.json(openapiDocument));
app.use("/docs", swaggerUi.serve, swaggerUi.setup(openapiDocument));

app.use("/auth", authRoutes);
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
