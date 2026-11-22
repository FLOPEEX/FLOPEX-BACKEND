import { Router } from "express";
import { TERMS_VERSION } from "../auth/auth.service";

// DRAFT legal pages, linked from sign-up. They describe what the app actually
// does, but are a starting point — have them reviewed for each country you
// launch in before relying on them. Bump TERMS_VERSION (auth.service.ts) on
// material changes so users are asked to accept again.

const contact = () => process.env.LEGAL_CONTACT_EMAIL ?? "[set LEGAL_CONTACT_EMAIL]";

function page(title: string, body: string) {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · Flopex</title>
<style>
  body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; max-width: 720px; margin: 0 auto;
         padding: 24px 20px 64px; color: #0C2118; line-height: 1.6; }
  h1 { font-size: 28px; margin-bottom: 4px; } h2 { font-size: 19px; margin-top: 28px; }
  .meta { color: #6B7770; font-size: 14px; } a { color: #0C8C48; }
</style></head>
<body><h1>${title}</h1><p class="meta">Version ${TERMS_VERSION}</p>${body}</body></html>`;
}

const terms = () =>
  page(
    "Terms of Service",
    `
<p>Flopex connects people who need work done ("clients") with people who do it ("workers"). By creating an account you agree to these terms.</p>
<h2>1. Your account</h2>
<p>You must be at least 18, give accurate information, verify your email address, and keep your login private. One person, one account. You're responsible for activity on your account.</p>
<h2>2. Flopex's role</h2>
<p>Flopex is a platform. Clients and workers agree jobs, prices and timing directly with each other. Flopex is not the employer of any worker and is not a party to the agreement between a client and a worker. We don't guarantee the quality, safety or legality of any job, or that any user is who they claim to be.</p>
<h2>3. Jobs and payment</h2>
<p>Prices are shown in the client's local currency and are agreed between the client and worker. Unless the app says otherwise, payment is made directly between them. Any taxes, licences or permits a job requires are the responsibility of the people doing and commissioning it.</p>
<h2>4. Acceptable use</h2>
<p>Don't post illegal, dangerous, discriminatory or misleading jobs or profiles; harass, threaten or defraud anyone; misuse other people's contact or location details; or try to break, scrape or overload the service. You can report a user from a job; we may suspend or remove accounts that break these rules.</p>
<h2>5. Ratings and content</h2>
<p>Ratings and messages must be honest and about real jobs. You keep ownership of what you post and give Flopex permission to display it in the app to operate the service.</p>
<h2>6. Ending your account</h2>
<p>You can delete your account at any time in the app (Profile › Settings › Delete account). We may suspend or close accounts that break these terms.</p>
<h2>7. Liability</h2>
<p>The service is provided "as is". To the extent the law allows, Flopex isn't liable for losses arising from jobs arranged through the app or from interactions between users. Nothing here limits rights you have under consumer law where you live.</p>
<h2>8. Changes</h2>
<p>We'll ask you to accept again in the app if these terms change materially.</p>
<h2>Contact</h2>
<p>${contact()}</p>`,
  );

const privacy = () =>
  page(
    "Privacy Policy",
    `
<p>This explains what Flopex collects, why, and the choices you have.</p>
<h2>What we collect</h2>
<ul>
  <li><b>Account:</b> email address, a password (stored only as a secure hash by our login provider, never by us), or your Google/Apple sign-in; optionally a verified phone number.</li>
  <li><b>Profile:</b> name, country, photo if added, and for workers your trades, experience, rates, availability and answers to trade questions.</li>
  <li><b>Location:</b> your device's location while the app is open, used to show what's near you and, for workers, to appear in nearby searches. Other users only ever see an approximate area (about 1 km) for clients and job sites until a job is agreed.</li>
  <li><b>Activity:</b> jobs you post or apply to, messages, ratings, reports and notifications.</li>
  <li><b>Device:</b> a push notification token.</li>
</ul>
<h2>Why we use it</h2>
<p>To run the marketplace (matching, job alerts, messaging, ratings), keep it safe (verification, abuse prevention, rate limits) and fix problems. We don't sell your personal data and don't use it for third-party advertising.</p>
<h2>Who processes it</h2>
<p>Service providers acting for us: Google Firebase (login, push notifications), Supabase (database), Vercel (hosting) and MapTiler (map display). Data may be processed outside your country under these providers' safeguards.</p>
<h2>Your choices and rights</h2>
<ul>
  <li><b>Download your data:</b> Profile › Settings › Download my data.</li>
  <li><b>Delete your account:</b> Profile › Settings › Delete account — this removes your profile, jobs, messages and login permanently.</li>
  <li><b>Location:</b> you can turn off location permission at any time; discovery won't work without it.</li>
  <li>Depending on where you live (e.g. GDPR in the EU/UK, NDPA in Nigeria) you may also have rights to correct, restrict or object to processing, and to complain to your data protection authority.</li>
</ul>
<h2>Retention</h2>
<p>We keep your data while your account exists. When you delete it, it's removed from our live systems straight away and from backups as they expire.</p>
<h2>Children</h2>
<p>Flopex is not for anyone under 18.</p>
<h2>Contact</h2>
<p>${contact()}</p>`,
  );

const router = Router();
router.get("/terms", (_req, res) => res.type("html").send(terms()));
router.get("/privacy", (_req, res) => res.type("html").send(privacy()));

export default router;
