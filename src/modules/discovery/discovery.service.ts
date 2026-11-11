import { Prisma } from "@prisma/client";
import { prisma } from "../../config/db";
import type {
  nearbyClientsQuerySchema,
  nearbyJobsQuerySchema,
  nearbyWorkersQuerySchema,
  upsertLocationSchema,
} from "./discovery.schemas";
import type { z } from "zod";

export async function upsertLocation(userId: string, input: z.infer<typeof upsertLocationSchema>) {
  // Only lat/lng are written here — the `geog` geography column is kept in
  // sync automatically by the locations_geog_sync trigger (see
  // prisma/postgis-followup-migration.sql), so application code never
  // touches it directly.
  return prisma.location.upsert({
    where: { userId },
    update: { lat: input.lat, lng: input.lng },
    create: { userId, lat: input.lat, lng: input.lng },
  });
}

export interface NearbyWorkerRow {
  userId: string;
  name: string;
  photoUrl: string | null;
  profession: string;
  experienceLevel: string;
  availability: string;
  bio: string | null;
  expectedRate: Prisma.Decimal | null;
  avgRating: Prisma.Decimal;
  ratingCount: number;
  lat: number;
  lng: number;
  distanceKm: number;
}

// FR-DIS-01/02/03: PostGIS ST_DWithin + ST_Distance on the geography column,
// backed by the GIST index — not a naive lat/lng bounding-box scan. This is
// the only place in the codebase that touches the raw `geog` column.
export async function findNearbyWorkers(
  input: z.infer<typeof nearbyWorkersQuerySchema>,
): Promise<NearbyWorkerRow[]> {
  const { lat, lng, radiusKm, profession, minRating, limit } = input;
  const radiusMeters = radiusKm * 1000;

  const professionFilter = profession
    ? Prisma.sql`AND wd.profession ILIKE ${`%${profession}%`}`
    : Prisma.empty;

  const ratingFilter =
    minRating !== undefined ? Prisma.sql`AND wd.avg_rating >= ${minRating}` : Prisma.empty;

  return prisma.$queryRaw<NearbyWorkerRow[]>`
    SELECT
      u.id AS "userId",
      p.name AS "name",
      p.photo_url AS "photoUrl",
      wd.profession AS "profession",
      wd.experience_level AS "experienceLevel",
      wd.availability AS "availability",
      wd.bio AS "bio",
      wd.expected_rate AS "expectedRate",
      wd.avg_rating AS "avgRating",
      wd.rating_count AS "ratingCount",
      l.lat AS "lat",
      l.lng AS "lng",
      ST_Distance(l.geog, ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography) / 1000 AS "distanceKm"
    FROM locations l
    JOIN users u ON u.id = l.user_id
    JOIN profiles p ON p.user_id = u.id
    JOIN worker_details wd ON wd.profile_id = p.id
    WHERE p.active_role = 'WORKER'
      AND u.is_suspended = false
      AND ST_DWithin(l.geog, ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography, ${radiusMeters})
      ${professionFilter}
      ${ratingFilter}
    ORDER BY "distanceKm" ASC
    LIMIT ${limit};
  `;
}

export interface NearbyClientRow {
  id: string;
  name: string;
  photoUrl: string | null;
  locationLabel: string | null;
  jobsPosted: number;
  jobsCompleted: number;
  // The latest open request (PENDING/COUNTERED/ACCEPTED/IN_PROGRESS) this
  // client has sent to the requesting worker — null when there is none, in
  // which case the pin is just a potential client.
  jobId: string | null;
  jobStatus: string | null;
  description: string | null;
  budget: number | null;
  timeframe: string | null;
  lat: number;
  lng: number;
  distanceKm: number;
  lastActiveAt: Date;
}

// Worker-side map: clients (hirers) near the worker. Unlike worker pins
// (which mark where a worker operates), a hirer's location is usually their
// home, so coordinates are snapped to a ~1.1 km grid (2 decimal places) and
// the distance is rounded to 0.5 km — precise enough to plot "a client in
// this neighbourhood", too coarse to pinpoint a house or trilaterate it from
// repeated queries. Radius filtering still uses the exact geography.
//
// Job requests are always addressed to one worker, so a pin only carries a
// jobId when that client has an open request to *this* worker. Those clients
// are listed first and are never hidden by the activeWithinDays staleness
// filter or by the client having since switched to worker mode.
export async function findNearbyClients(
  workerId: string,
  input: z.infer<typeof nearbyClientsQuerySchema>,
): Promise<NearbyClientRow[]> {
  const { lat, lng, radiusKm, activeWithinDays, limit } = input;
  const radiusMeters = radiusKm * 1000;

  return prisma.$queryRaw<NearbyClientRow[]>`
    SELECT
      u.id AS "id",
      p.name AS "name",
      p.photo_url AS "photoUrl",
      hd.location_label AS "locationLabel",
      (SELECT COUNT(*)::int FROM job_requests jr WHERE jr.hirer_id = u.id) AS "jobsPosted",
      (SELECT COUNT(*)::int FROM job_requests jr WHERE jr.hirer_id = u.id AND jr.status = 'COMPLETED') AS "jobsCompleted",
      j.id AS "jobId",
      j.status::text AS "jobStatus",
      j.description AS "description",
      j.current_budget::float8 AS "budget",
      j.timeframe AS "timeframe",
      ROUND(l.lat::numeric, 2)::float8 AS "lat",
      ROUND(l.lng::numeric, 2)::float8 AS "lng",
      (ROUND((ST_Distance(l.geog, ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography) / 500)::numeric) / 2.0)::float8 AS "distanceKm",
      l.updated_at AS "lastActiveAt"
    FROM locations l
    JOIN users u ON u.id = l.user_id
    JOIN profiles p ON p.user_id = u.id
    LEFT JOIN hirer_details hd ON hd.profile_id = p.id
    LEFT JOIN LATERAL (
      SELECT jr.id, jr.status, jr.description, jr.current_budget, jr.timeframe
      FROM job_requests jr
      WHERE jr.hirer_id = u.id
        AND jr.worker_id = ${workerId}
        AND jr.status IN ('PENDING', 'COUNTERED', 'ACCEPTED', 'IN_PROGRESS')
      ORDER BY jr.created_at DESC
      LIMIT 1
    ) j ON true
    WHERE u.is_suspended = false
      AND u.id <> ${workerId}
      AND (
        j.id IS NOT NULL
        OR (p.active_role = 'HIRER'
            AND l.updated_at >= NOW() - make_interval(days => ${activeWithinDays}::int))
      )
      AND ST_DWithin(l.geog, ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography, ${radiusMeters})
    ORDER BY (j.id IS NULL) ASC, "distanceKm" ASC, l.updated_at DESC
    LIMIT ${limit};
  `;
}

export interface NearbyJobRow {
  jobId: string;
  // OPEN: posted to everyone, worker applies. DIRECT: sent to this worker.
  kind: "OPEN" | "DIRECT";
  jobStatus: string;
  description: string;
  budget: number;
  timeframe: string;
  locationLabel: string | null;
  postedAt: Date;
  clientId: string;
  clientName: string;
  clientPhotoUrl: string | null;
  clientJobsCompleted: number;
  applicantCount: number;
  // This worker's application to an OPEN job, if any.
  myApplicationStatus: string | null;
  lat: number;
  lng: number;
  distanceKm: number;
}

// Worker-side map: one pin per job. Pins sit at the job's own location (or
// the client's saved location for older direct requests that have none),
// approximated to ~1.1 km / 0.5 km for the same privacy reasons as
// findNearbyClients — the exact location is only in GET /jobs/:id once the
// worker is a party to the job. Direct requests are listed first.
export async function findNearbyJobs(
  workerId: string,
  input: z.infer<typeof nearbyJobsQuerySchema>,
): Promise<NearbyJobRow[]> {
  const { lat, lng, radiusKm, postedWithinDays, limit } = input;
  const radiusMeters = radiusKm * 1000;
  const origin = Prisma.sql`ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography`;

  return prisma.$queryRaw<NearbyJobRow[]>`
    SELECT
      j.id AS "jobId",
      CASE WHEN j.status = 'OPEN' THEN 'OPEN' ELSE 'DIRECT' END AS "kind",
      j.status::text AS "jobStatus",
      j.description AS "description",
      j.current_budget::float8 AS "budget",
      j.timeframe AS "timeframe",
      j.location_label AS "locationLabel",
      j.created_at AS "postedAt",
      u.id AS "clientId",
      p.name AS "clientName",
      p.photo_url AS "clientPhotoUrl",
      (SELECT COUNT(*)::int FROM job_requests jr WHERE jr.hirer_id = u.id AND jr.status = 'COMPLETED') AS "clientJobsCompleted",
      (SELECT COUNT(*)::int FROM job_applications a WHERE a.job_request_id = j.id AND a.status = 'PENDING') AS "applicantCount",
      ma.status::text AS "myApplicationStatus",
      ROUND(pt.lat::numeric, 2)::float8 AS "lat",
      ROUND(pt.lng::numeric, 2)::float8 AS "lng",
      (ROUND((ST_Distance(pt.geog, ${origin}) / 500)::numeric) / 2.0)::float8 AS "distanceKm"
    FROM job_requests j
    JOIN users u ON u.id = j.hirer_id
    JOIN profiles p ON p.user_id = u.id
    LEFT JOIN locations hl ON hl.user_id = u.id
    LEFT JOIN job_applications ma ON ma.job_request_id = j.id AND ma.worker_id = ${workerId}
    CROSS JOIN LATERAL (
      SELECT
        COALESCE(j.geog, hl.geog) AS geog,
        COALESCE(j.lat, hl.lat) AS lat,
        COALESCE(j.lng, hl.lng) AS lng
    ) pt
    WHERE u.is_suspended = false
      AND u.id <> ${workerId}
      AND (
        (j.status = 'OPEN'
          AND j.created_at >= NOW() - make_interval(days => ${postedWithinDays}::int))
        OR (j.worker_id = ${workerId}
          AND j.status IN ('PENDING', 'COUNTERED', 'ACCEPTED', 'IN_PROGRESS'))
      )
      AND pt.geog IS NOT NULL
      AND ST_DWithin(pt.geog, ${origin}, ${radiusMeters})
    ORDER BY (j.status = 'OPEN') ASC, "distanceKm" ASC, j.created_at DESC
    LIMIT ${limit};
  `;
}
