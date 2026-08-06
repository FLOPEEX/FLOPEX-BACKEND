-- This file is NOT auto-applied. It becomes migration 2, applied AFTER the
-- initial `prisma migrate dev --name init` has been run against a real
-- Supabase database (see README.md "Database setup").
--
-- Turn it into a real migration with:
--   npx prisma migrate dev --create-only --name enable_postgis_location_geog
-- then paste this file's contents into the generated migration.sql, then:
--   npx prisma migrate dev
--
-- This adds a PostGIS geography column to "locations", kept in sync with
-- lat/lng via a trigger so application code never has to manage it directly.
-- All reads of this column happen through raw SQL in discovery.service.ts.

CREATE EXTENSION IF NOT EXISTS postgis;

ALTER TABLE "locations" ADD COLUMN "geog" geography(Point, 4326);

CREATE INDEX "locations_geog_gist_idx" ON "locations" USING GIST ("geog");

CREATE OR REPLACE FUNCTION locations_set_geog()
RETURNS trigger AS $$
BEGIN
  NEW."geog" := ST_SetSRID(ST_MakePoint(NEW."lng", NEW."lat"), 4326)::geography;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER locations_geog_sync
BEFORE INSERT OR UPDATE OF "lat", "lng" ON "locations"
FOR EACH ROW EXECUTE FUNCTION locations_set_geog();

-- Backfill geog for any rows that existed before this migration (none expected
-- on a fresh MVP database, included for safety/idempotency).
UPDATE "locations" SET "lat" = "lat";
