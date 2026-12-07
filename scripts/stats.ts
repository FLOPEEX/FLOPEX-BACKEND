/**
 * The hiring funnel straight from the database — where people drop off.
 *
 *   npm run stats              # all time
 *   npm run stats -- --days 7  # signups and jobs from the last 7 days
 *
 * Counts every account and job, unlike Firebase Analytics, which only sees
 * app versions that log events. Uses the DATABASE_URL in .env.
 */
import type { JobStatus } from "@prisma/client";
import { prisma } from "../src/config/db";

const HIRED: JobStatus[] = ["ACCEPTED", "IN_PROGRESS", "COMPLETED"];
const STARTED: JobStatus[] = ["IN_PROGRESS", "COMPLETED"];

function since(): Date | undefined {
  const i = process.argv.indexOf("--days");
  const days = i >= 0 ? Number(process.argv[i + 1]) : NaN;
  return Number.isFinite(days) && days > 0 ? new Date(Date.now() - days * 86_400_000) : undefined;
}

/** A job "reached" a status if it's there now or passed through it. */
function reached(statuses: JobStatus[]) {
  return { OR: [{ status: { in: statuses } }, { statusEvents: { some: { status: { in: statuses } } } }] };
}

async function main() {
  const from = since();
  const created = from ? { createdAt: { gte: from } } : {};

  const [users, profiles, workers, clients] = await Promise.all([
    prisma.user.count({ where: created }),
    prisma.profile.count({ where: { user: created } }),
    prisma.workerDetails.count({ where: { profile: { user: created } } }),
    prisma.hirerDetails.count({ where: { profile: { user: created } } }),
  ]);

  const job = (extra: object = {}) => prisma.jobRequest.count({ where: { ...created, ...extra } });
  const [posted, open, openWithApplicants, hired, started, completed, rated, cancelled] = await Promise.all([
    job(),
    job({ workerId: null }),
    job({ workerId: null, applications: { some: {} } }),
    job(reached(HIRED)),
    job(reached(STARTED)),
    job(reached(["COMPLETED"])),
    job({ ratings: { some: {} } }),
    job({ status: "CANCELLED" }),
  ]);
  const direct = posted - open;

  const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : "—");
  const row = (label: string, n: number, of?: number, ofLabel?: string) =>
    console.log(`  ${label.padEnd(32)} ${String(n).padStart(6)}   ${of === undefined ? "" : `${pct(n, of).padStart(4)} of ${ofLabel}`}`);

  console.log(`\nFlopex funnel — ${from ? `since ${from.toISOString().slice(0, 10)}` : "all time"}\n`);
  console.log("People");
  row("Signed up", users);
  row("Finished profile", profiles, users, "signed up");
  row("  set up as worker", workers, profiles, "profiles");
  row("  set up as client", clients, profiles, "profiles");
  console.log("\nJobs");
  row("Posted", posted);
  row("  sent to one worker", direct, posted, "posted");
  row("  open to everyone nearby", open, posted, "posted");
  row("  open jobs that got applicants", openWithApplicants, open, "open");
  row("Hired (worker agreed/picked)", hired, posted, "posted");
  row("Started", started, hired, "hired");
  row("Completed", completed, started, "started");
  row("Rated", rated, completed, "completed");
  row("Cancelled", cancelled, posted, "posted");
  console.log();
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
