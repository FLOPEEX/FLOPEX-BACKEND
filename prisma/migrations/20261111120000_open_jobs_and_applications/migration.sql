-- Open jobs: a hirer can post a job to all nearby workers (status OPEN,
-- worker_id NULL). Workers apply via job_applications; the hirer selects one.
-- Purely additive: existing rows and the currently deployed code are unaffected.

-- CreateEnum
CREATE TYPE "ApplicationStatus" AS ENUM ('PENDING', 'SELECTED', 'REJECTED', 'WITHDRAWN');

-- AlterEnum
ALTER TYPE "JobStatus" ADD VALUE 'OPEN';

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'NEW_APPLICATION';

-- AlterTable
ALTER TABLE "job_requests" ADD COLUMN     "geog" geography(Point,4326),
ADD COLUMN     "lat" DOUBLE PRECISION,
ADD COLUMN     "lng" DOUBLE PRECISION,
ALTER COLUMN "worker_id" DROP NOT NULL;

-- CreateTable
CREATE TABLE "job_applications" (
    "id" TEXT NOT NULL,
    "job_request_id" TEXT NOT NULL,
    "worker_id" TEXT NOT NULL,
    "amount" DECIMAL(12,2),
    "message" TEXT,
    "status" "ApplicationStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "job_applications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "job_applications_worker_id_idx" ON "job_applications"("worker_id");

-- CreateIndex
CREATE UNIQUE INDEX "job_applications_job_request_id_worker_id_key" ON "job_applications"("job_request_id", "worker_id");

-- AddForeignKey
ALTER TABLE "job_applications" ADD CONSTRAINT "job_applications_job_request_id_fkey" FOREIGN KEY ("job_request_id") REFERENCES "job_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_applications" ADD CONSTRAINT "job_applications_worker_id_fkey" FOREIGN KEY ("worker_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Keep job_requests.geog in sync with lat/lng (same pattern as locations).
-- lat/lng are optional here, so NULL coordinates clear geog.
CREATE OR REPLACE FUNCTION job_requests_set_geog()
RETURNS trigger AS $$
BEGIN
  IF NEW."lat" IS NULL OR NEW."lng" IS NULL THEN
    NEW."geog" := NULL;
  ELSE
    NEW."geog" := ST_SetSRID(ST_MakePoint(NEW."lng", NEW."lat"), 4326)::geography;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER job_requests_geog_sync
BEFORE INSERT OR UPDATE OF "lat", "lng" ON "job_requests"
FOR EACH ROW EXECUTE FUNCTION job_requests_set_geog();

CREATE INDEX "job_requests_geog_gist_idx" ON "job_requests" USING GIST ("geog");
