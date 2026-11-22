-- Job categories and pay types.
--   * categories: the kinds of work, as rows (not an enum) so they and their
--     extra worker questions can change without an app release.
--   * worker_categories: each worker's 1–3 categories, each with its own
--     experience, rate + pay unit and answers.
--   * job_requests.category_id / pay_type: what a job is and how it pays.
-- Purely additive: existing rows and the currently deployed code keep working.
-- Existing workers' free-text professions are mapped onto a category below.

-- CreateEnum
CREATE TYPE "PayType" AS ENUM ('ONE_OFF', 'DAILY', 'MONTHLY', 'HOURLY');

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'NEW_JOB_NEARBY';

-- AlterTable
ALTER TABLE "worker_details" ADD COLUMN     "expected_pay_type" "PayType";

-- AlterTable
ALTER TABLE "job_requests" ADD COLUMN     "category_id" TEXT,
ADD COLUMN     "pay_type" "PayType" NOT NULL DEFAULT 'ONE_OFF';

-- CreateTable
CREATE TABLE "categories" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "icon" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "questions" JSONB NOT NULL DEFAULT '[]',

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "worker_categories" (
    "id" TEXT NOT NULL,
    "worker_details_id" TEXT NOT NULL,
    "category_id" TEXT NOT NULL,
    "experience_level" TEXT NOT NULL,
    "rate" DECIMAL(12,2),
    "pay_type" "PayType",
    "bio" TEXT,
    "answers" JSONB NOT NULL DEFAULT '{}',
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "worker_categories_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "worker_categories_category_id_idx" ON "worker_categories"("category_id");

-- CreateIndex
CREATE UNIQUE INDEX "worker_categories_worker_details_id_category_id_key" ON "worker_categories"("worker_details_id", "category_id");

-- CreateIndex
CREATE INDEX "job_requests_category_id_idx" ON "job_requests"("category_id");

-- AddForeignKey
ALTER TABLE "worker_categories" ADD CONSTRAINT "worker_categories_worker_details_id_fkey" FOREIGN KEY ("worker_details_id") REFERENCES "worker_details"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "worker_categories" ADD CONSTRAINT "worker_categories_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_requests" ADD CONSTRAINT "job_requests_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Seed: starting categories. Edit rows (or add new ones) any time; the app
-- reads them from GET /categories.
INSERT INTO "categories" ("id", "name", "icon", "sort_order", "questions") VALUES
  ('plumbing',          'Plumbing',                  'plumbing',              10,  '[]'),
  ('electrical',        'Electrical',                'electrical_services',   20,  '[]'),
  ('carpentry',         'Carpentry & Furniture',     'carpenter',             30,  '[]'),
  ('painting',          'Painting',                  'format_paint',          40,  '[]'),
  ('tiling',            'Tiling & Masonry',          'construction',          50,  '[]'),
  ('cleaning',          'Cleaning',                  'cleaning_services',     60,  '[]'),
  ('laundry',           'Laundry & Ironing',         'local_laundry_service', 70,  '[]'),
  ('tailoring',         'Tailoring & Fashion',       'checkroom',             80,  '[]'),
  ('hair_beauty',       'Hair & Beauty',             'content_cut',           90,
    '[{"key":"homeService","label":"Do you offer home service?","type":"boolean"}]'),
  ('mechanic',          'Auto Mechanic',             'car_repair',            100, '[]'),
  ('driving',           'Driving',                   'drive_eta',             110,
    '[{"key":"hasLicense","label":"Do you have a valid driver''s licence?","type":"boolean","required":true},
      {"key":"vehicle","label":"What do you drive?","type":"select","options":["Car","Bus","Truck","Motorbike","Tricycle (Keke)"],"required":true}]'),
  ('generator_ac',      'Generator & AC Repair',     'ac_unit',               120, '[]'),
  ('phone_electronics', 'Phone & Electronics Repair','phone_android',         130, '[]'),
  ('tutoring',          'Tutoring',                  'school',                140,
    '[{"key":"subjects","label":"Subjects you teach","type":"text","required":true},
      {"key":"level","label":"Highest level you teach","type":"select","options":["Primary","Secondary","WAEC / JAMB prep","University"],"required":true}]'),
  ('catering',          'Catering & Cooking',        'restaurant',            150,
    '[{"key":"events","label":"Do you cater for events?","type":"boolean"}]'),
  ('domestic',          'Nanny & Domestic Help',     'child_care',            160,
    '[{"key":"arrangement","label":"Live-in or live-out?","type":"select","options":["Live-in","Live-out","Either"],"required":true}]'),
  ('moving',            'Moving & Labour',           'local_shipping',        170, '[]'),
  ('security',          'Security',                  'security',              180, '[]'),
  ('tech_digital',      'Tech & Digital',            'computer',              190,
    '[{"key":"skills","label":"What do you do? (e.g. websites, graphic design, social media)","type":"text","required":true},
      {"key":"remote","label":"Can you work remotely?","type":"boolean"}]'),
  ('other',             'Other',                     'handyman',              1000,'[]');

-- Backfill: give every existing worker one category from their free-text
-- profession (anything unrecognised goes to "other"). Their old rate was
-- entered under an "Hourly rate" label, so it keeps HOURLY until they edit it.
INSERT INTO "worker_categories"
  ("id", "worker_details_id", "category_id", "experience_level", "rate", "pay_type", "bio", "position", "updated_at")
SELECT
  gen_random_uuid()::text,
  wd."id",
  CASE
    WHEN wd."profession" ~* 'plumb'                                         THEN 'plumbing'
    WHEN wd."profession" ~* 'electric|wiring'                               THEN 'electrical'
    WHEN wd."profession" ~* 'carpent|furnitur|wood'                         THEN 'carpentry'
    WHEN wd."profession" ~* 'paint'                                         THEN 'painting'
    WHEN wd."profession" ~* 'til(e|er|ing)|mason|bricklay|builder'          THEN 'tiling'
    WHEN wd."profession" ~* 'laundr|ironing|dry ?clean'                     THEN 'laundry'
    WHEN wd."profession" ~* 'clean|janitor'                                 THEN 'cleaning'
    WHEN wd."profession" ~* 'tailor|fashion|seamstress|sew'                 THEN 'tailoring'
    WHEN wd."profession" ~* 'hair|barb|make ?up|beaut|nail|braid|stylist'   THEN 'hair_beauty'
    WHEN wd."profession" ~* 'mechanic|vulcani'                              THEN 'mechanic'
    WHEN wd."profession" ~* 'driv|chauffeur'                                THEN 'driving'
    WHEN wd."profession" ~* 'generator|\yac\y|air ?condition|fridge|refrigerat' THEN 'generator_ac'
    WHEN wd."profession" ~* 'develop|programm|software|engineer|design|writer|copywrit|social media|marketing|\yit\y|data' THEN 'tech_digital'
    WHEN wd."profession" ~* 'phone|laptop|electronic|computer'              THEN 'phone_electronics'
    WHEN wd."profession" ~* 'tutor|teach|lesson'                            THEN 'tutoring'
    WHEN wd."profession" ~* 'cook|chef|cater|bak(er|ing)'                   THEN 'catering'
    WHEN wd."profession" ~* 'nanny|housekeep|maid|domestic|babysit|house ?help' THEN 'domestic'
    WHEN wd."profession" ~* 'mover|moving|labou?r|porter'                   THEN 'moving'
    WHEN wd."profession" ~* 'security|guard'                                THEN 'security'
    ELSE 'other'
  END,
  wd."experience_level",
  wd."expected_rate",
  CASE WHEN wd."expected_rate" IS NOT NULL THEN 'HOURLY'::"PayType" END,
  wd."bio",
  0,
  CURRENT_TIMESTAMP
FROM "worker_details" wd;

UPDATE "worker_details" SET "expected_pay_type" = 'HOURLY' WHERE "expected_rate" IS NOT NULL;
