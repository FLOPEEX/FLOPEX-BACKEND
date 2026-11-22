/**
 * Dev/testing helper for managing user accounts across Firebase Auth + Postgres.
 *
 *   npm run users -- list
 *   npm run users -- delete <email|userId|firebaseUid> [more...]
 *   npm run users -- set-password <email> <newPassword>
 *
 * Passwords cannot be read back: Firebase stores only salted hashes. Use
 * `set-password` to give a test account a known password instead.
 *
 * Uses whatever DATABASE_URL / FIREBASE_* are in .env — be sure it points at
 * the environment you mean to touch.
 */
import { prisma } from "../src/config/db";
import { firebaseAuth } from "../src/config/firebase";
import type { UserRecord } from "firebase-admin/auth";

async function allFirebaseUsers(): Promise<UserRecord[]> {
  const out: UserRecord[] = [];
  let pageToken: string | undefined;
  do {
    const page = await firebaseAuth.listUsers(1000, pageToken);
    out.push(...page.users);
    pageToken = page.pageToken;
  } while (pageToken);
  return out;
}

async function list() {
  const [dbUsers, fbUsers] = await Promise.all([
    prisma.user.findMany({
      orderBy: { createdAt: "desc" },
      include: { profile: { select: { name: true, activeRole: true } } },
    }),
    allFirebaseUsers(),
  ]);
  const dbByUid = new Map(dbUsers.map((u) => [u.firebaseUid, u]));

  const rows = fbUsers.map((fb) => {
    const db = dbByUid.get(fb.uid);
    dbByUid.delete(fb.uid);
    return {
      email: fb.email ?? "",
      name: db?.profile?.name ?? "",
      role: db?.profile?.activeRole ?? "",
      provider: fb.providerData.map((p) => p.providerId).join(",") || "-",
      admin: db?.isAdmin ? "yes" : "",
      suspended: db?.isSuspended ? "yes" : "",
      inDb: db ? "yes" : "NO",
      userId: db?.id ?? "",
      firebaseUid: fb.uid,
      created: fb.metadata.creationTime,
    };
  });
  // Postgres rows whose Firebase account no longer exists.
  for (const db of dbByUid.values()) {
    rows.push({
      email: db.email,
      name: db.profile?.name ?? "",
      role: db.profile?.activeRole ?? "",
      provider: db.authProvider,
      admin: db.isAdmin ? "yes" : "",
      suspended: db.isSuspended ? "yes" : "",
      inDb: "yes (no Firebase acct)",
      userId: db.id,
      firebaseUid: db.firebaseUid,
      created: db.createdAt.toUTCString(),
    });
  }

  console.table(rows);
  console.log(`${fbUsers.length} Firebase accounts, ${dbUsers.length} Postgres users`);
}

async function resolve(key: string) {
  const db = await prisma.user.findFirst({
    where: { OR: [{ email: key }, { id: key }, { firebaseUid: key }] },
  });
  let fb: UserRecord | null = null;
  try {
    fb = key.includes("@")
      ? await firebaseAuth.getUserByEmail(key)
      : await firebaseAuth.getUser(db?.firebaseUid ?? key);
  } catch {
    if (db) {
      fb = await firebaseAuth.getUser(db.firebaseUid).catch(() => null);
    }
  }
  return { db, fb };
}

async function remove(keys: string[]) {
  for (const key of keys) {
    const { db, fb } = await resolve(key);
    if (!db && !fb) {
      console.log(`✗ ${key}: not found`);
      continue;
    }
    if (db) {
      // job_requests.hirer_id/worker_id and ratings.rater_id/ratee_id have no FK,
      // so clean them up by hand. Everything else cascades from users.
      await prisma.$transaction([
        prisma.jobRequest.deleteMany({
          where: { OR: [{ hirerId: db.id }, { workerId: db.id }] },
        }),
        prisma.rating.deleteMany({
          where: { OR: [{ raterId: db.id }, { rateeId: db.id }] },
        }),
        prisma.user.delete({ where: { id: db.id } }),
      ]);
    }
    if (fb) await firebaseAuth.deleteUser(fb.uid);
    console.log(
      `✓ deleted ${db?.email ?? fb?.email ?? key}` +
        ` (postgres: ${db ? "yes" : "n/a"}, firebase: ${fb ? "yes" : "n/a"})`,
    );
  }
}

async function setPassword(email: string, password: string) {
  if (password.length < 6) throw new Error("Firebase requires at least 6 characters");
  const fb = await firebaseAuth.getUserByEmail(email);
  await firebaseAuth.updateUser(fb.uid, { password });
  console.log(`✓ password for ${email} updated`);
}

async function main() {
  const [cmd, ...args] = process.argv.slice(2);
  switch (cmd) {
    case "list":
      return list();
    case "delete":
      if (!args.length) throw new Error("usage: delete <email|userId|firebaseUid> [...]");
      return remove(args);
    case "set-password":
      if (args.length !== 2) throw new Error("usage: set-password <email> <newPassword>");
      return setPassword(args[0]!, args[1]!);
    default:
      console.log("usage: npm run users -- <list | delete <key...> | set-password <email> <pw>>");
  }
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
