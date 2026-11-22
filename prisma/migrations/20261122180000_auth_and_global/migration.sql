-- Stronger auth + going global.
--   * users: terms acceptance, session revocation cut-off.
--   * profiles: country (default NG for everyone so far), verified phone.
--   * job_requests / worker_categories: currency (existing rows are NGN).
--   * categories: optional country list (empty = everywhere).
--   * device_tokens: iOS.
-- Purely additive; the deployed code keeps working.

-- AlterEnum
ALTER TYPE "DevicePlatform" ADD VALUE 'IOS';

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "sessions_revoked_at" TIMESTAMP(3),
ADD COLUMN     "terms_accepted_at" TIMESTAMP(3),
ADD COLUMN     "terms_version" TEXT;

-- AlterTable
ALTER TABLE "profiles" ADD COLUMN     "country_code" TEXT NOT NULL DEFAULT 'NG',
ADD COLUMN     "phone" TEXT,
ADD COLUMN     "phone_verified_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "categories" ADD COLUMN     "countries" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "worker_categories" ADD COLUMN     "currency" TEXT NOT NULL DEFAULT 'NGN';

-- AlterTable
ALTER TABLE "job_requests" ADD COLUMN     "currency" TEXT NOT NULL DEFAULT 'NGN';


-- Make the starting questions read well outside Nigeria too.
UPDATE "categories" SET "questions" = '[{"key":"hasLicense","label":"Do you have a valid driving licence?","type":"boolean","required":true},
  {"key":"vehicle","label":"What do you drive?","type":"select","options":["Car","Van / Bus","Truck","Motorbike","Tricycle / Keke"],"required":true}]'
WHERE "id" = 'driving';
UPDATE "categories" SET "questions" = '[{"key":"subjects","label":"Subjects you teach","type":"text","required":true},
  {"key":"level","label":"Highest level you teach","type":"select","options":["Primary / Elementary","Secondary / High school","Exam prep (WAEC, JAMB, SAT…)","University"],"required":true}]'
WHERE "id" = 'tutoring';
-- Existing answers keep their meaning under the new option labels.
UPDATE "worker_categories" SET "answers" = jsonb_set("answers", '{vehicle}', '"Tricycle / Keke"') WHERE "answers"->>'vehicle' = 'Tricycle (Keke)';
UPDATE "worker_categories" SET "answers" = jsonb_set("answers", '{vehicle}', '"Van / Bus"') WHERE "answers"->>'vehicle' = 'Bus';
UPDATE "worker_categories" SET "answers" = jsonb_set("answers", '{level}', '"Primary / Elementary"') WHERE "answers"->>'level' = 'Primary';
UPDATE "worker_categories" SET "answers" = jsonb_set("answers", '{level}', '"Secondary / High school"') WHERE "answers"->>'level' = 'Secondary';
UPDATE "worker_categories" SET "answers" = jsonb_set("answers", '{level}', '"Exam prep (WAEC, JAMB, SAT…)"') WHERE "answers"->>'level' = 'WAEC / JAMB prep';
