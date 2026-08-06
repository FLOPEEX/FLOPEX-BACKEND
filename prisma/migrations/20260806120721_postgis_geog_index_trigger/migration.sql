-- The postgis extension and the "geog" column itself were already created in
-- 0001_init (the geog column came along for free via Prisma's Unsupported()
-- type on the Location model). This migration adds the GIST index and the
-- trigger that keeps "geog" in sync with lat/lng, so application code never
-- has to manage that column directly.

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
