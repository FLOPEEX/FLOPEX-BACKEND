import { Prisma } from "@prisma/client";
import { prisma } from "../../config/db";
import type { nearbyWorkersQuerySchema, upsertLocationSchema } from "./discovery.schemas";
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
