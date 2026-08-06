# FLOPEX — PRD + FRD · Zero-Budget MVP v1.0

**Work moves. Fast.**

| | |
|---|---|
| Document | FLOPEX-PRD-FRD-v1.0 |
| Date | July 2026 |
| Status | Draft — Engineering build reference |
| Constraint | MVP requires no paid third-party services, business registration, or hosting spend. Phase 2 items are explicitly deferred (Section 6, Section 24). |

Product & Functional Requirements for Engineering · Prepared for a single-developer, free-tier build

## Table of Contents

**Part 1 — Product Requirements Document**
1. Purpose of This Document
2. Product Vision
3. Problem Statement
4. Target Users & Personas
5. Goals & Success Metrics
6. MVP Scope
7. Feature Prioritization (MoSCoW)
8. Risks & Mitigations
9. Release Plan

**Part 2 — Functional Requirements Document**
10. Introduction
11. Authentication
12. Onboarding
13. Worker & Hirer Profiles
14. Job Discovery
15. Job Request Lifecycle
16. In-App Messaging
17. Ratings & Reviews
18. Notifications
19. Admin
20. Non-Functional Requirements
21. Data Model
22. Platform Permissions
23. Third-Party Integrations
24. Phase 2 Roadmap
25. Compliance Notes

---

# Part 1 — Product Requirements Document (PRD)

## 1. Purpose of This Document

Defines what Flopex's MVP should do and why (Part 1), and precisely how each module should behave (Part 2), so a single developer can build a working, launchable product without funding, third-party billing accounts, or a registered company. Every requirement below has been filtered through one question: *does this need money to exist, or just engineering time?* Anything in the former category is pushed to the Phase 2 roadmap (Section 9 and Section 24).

## 2. Product Vision

Flopex is a mobile-first, map-driven job marketplace connecting people who need work done with people who can do it — from manual trades (plumbing, electrical, cleaning) to online/remote gigs — in one fast, trust-driven app. Nigeria-first, with the core loop proven before any monetization or paid infrastructure is added.

## 3. Problem Statement

- Finding trustworthy local workers (or local work) is fragmented across word-of-mouth, WhatsApp groups, and informal referrals.
- Existing global gig platforms are not built around proximity-based, map-first discovery for informal and semi-formal work in Nigerian markets.
- There is no lightweight way for a hirer to see who is actually near them right now and gauge trust before making contact.

## 4. Target Users & Personas

**The Worker**
Needs: Get discovered for jobs matching their skill and location; build a visible trust record over time.
Pain points: No central place to be found; reputation doesn't travel between informal jobs.

**The Casual Hirer**
Needs: Quickly find someone nearby, see if they're trustworthy, and agree on a job without friction.
Pain points: Currently relies on personal networks; no way to compare multiple nearby workers at once.

**The Admin (you, initially)**
Needs: A lightweight way to see reported issues and suspend abusive accounts without a full support team.

> **Note:** Business Hirer, with company verification, is explicitly deferred to Phase 2 (Section 6) since verification workflow adds scope without being required to prove the core loop.

## 5. Goals & Success Metrics

| Goal | Success Metric |
|---|---|
| Prove the core discovery loop works | A hirer can find, view, and request a nearby worker in under 3 taps |
| Workers get real visibility | A completed worker profile appears in map/list search results within 60 seconds of publishing |
| Trust signal exists from day one | Every completed job produces a two-way rating; ratings visibly affect list order |
| Launch before year end, at zero cost | MVP live on free-tier hosting, installable by real users, before Dec 31 |

## 6. MVP Scope

### In Scope (build now, free-tier only)
- Auth: Google Sign-In + Email/Password (Firebase Auth, free)
- Worker & Hirer profiles, switchable roles
- Map + list job/worker discovery (OpenStreetMap, no paid Maps API)
- Job request lifecycle: request → accept/reject/counter → in progress → completed/cancelled
- Basic in-app messaging tied to a job request (polling-based, no persistent socket infra)
- Two-way ratings & reviews
- In-app notification center
- Lightweight admin: flag/report a user, suspend an account

### Explicitly Out of Scope for MVP (Phase 2 — requires funding/registration)

| Feature | Why it's deferred |
|---|---|
| In-app payments (Paystack/Flutterwave) | Requires registered business + merchant account |
| Apple Sign-In / iOS App Store distribution | Requires paid Apple Developer Program ($99/yr) |
| Phone/OTP authentication | Requires paid SMS gateway (Termii/Africa's Talking) |
| Live, continuously-updating GPS tracking | Needs persistent real-time infra beyond free-tier hosting norms |
| Business Hirer tier with company verification | Manual/paid verification workflow, no MVP users need it yet |
| Push notifications via APNs (iOS) | Same Apple Developer gate as above; Android push (FCM) is free and in scope |

## 7. Feature Prioritization (MoSCoW)

| Tier | Includes |
|---|---|
| MUST HAVE | Auth (Google + Email), Worker/Hirer profiles, Map + list discovery, Job request lifecycle, Ratings |
| SHOULD HAVE | In-app messaging (polling), In-app notification center, Android push (FCM) |
| COULD HAVE | Saved/favorite workers, basic search filters, profile photo upload |
| WON'T HAVE | Payments, iOS distribution, OTP auth, live tracking, Business Hirer verification |

## 8. Risks & Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| No payment integration means no transaction record or platform fee capture | Medium | Explicitly out of scope by design; job completion marked in-app for rating purposes only, money changes hands off-platform for now |
| No ID/KYC verification for workers at MVP | High | Optional profile-completeness indicator as a soft trust signal; manual admin review as a lightweight stand-in before formal KYC is affordable |
| Fake or retaliatory ratings | Medium | Ratings only unlockable after mutual completion; flag unusual rating patterns for admin review |
| Free-tier hosting cold starts / sleep | Low-Medium | Accepted MVP tradeoff; revisit hosting tier once usage data justifies it |
| Real-time chat infra doesn't fit free serverless hosting well | Medium | Build messaging as REST + client-side polling instead of Socket.io/WebSockets; upgrade later if usage justifies it |

## 9. Release Plan

| Phase | Scope | Unlocked by |
|---|---|---|
| Phase 1 — Free MVP | Everything in Section 6 "In Scope" | Nothing — buildable now with only engineering time |
| Phase 2 — Monetization & Formalization | Payments, Business Hirer verification, iOS distribution, OTP auth | Company registration + initial funding/revenue |
| Phase 3 — Real-time & Scale | Live GPS tracking, persistent chat infra, push via APNs | Usage data justifying paid infra upgrade |

---

# Part 2 — Functional Requirements Document (FRD)

## 10. Introduction

Each requirement has a unique ID (FR-\<MODULE\>-\<NN\>), a priority per the MoSCoW table above, and acceptance criteria.

Priority key: **MUST** = MVP blocker · **SHOULD** = MVP target, can slip · **COULD** = fast-follow · **WON'T** = Phase 2+

## 11. Authentication

| ID | Requirement | Description | Priority | Acceptance Criteria |
|---|---|---|---|---|
| FR-AUTH-01 | Google Sign-In | User authenticates via Google OAuth through Firebase Auth | Must | Successful sign-in creates a User record on first login; no separate registration form required |
| FR-AUTH-02 | Email/password sign-up | User can create an account with email + password | Must | Password stored via Firebase Auth (never in app DB); min 8-character validation client-side |
| FR-AUTH-03 | Session persistence | User stays signed in across app restarts | Must | Firebase ID token refreshed silently; no re-login within a valid session |
| FR-AUTH-04 | Apple Sign-In | Sign in with Apple ID | Won't | Requires paid Apple Developer Program; not built until iOS distribution is funded |
| FR-AUTH-05 | Phone/OTP sign-in | Sign in via phone number + SMS code | Won't | Requires paid SMS gateway; deferred |

## 12. Onboarding

| ID | Requirement | Description | Priority | Acceptance Criteria |
|---|---|---|---|---|
| FR-ONB-01 | Welcome flow | Short animated intro explaining the app | Should | 2–3 screens max, skippable |
| FR-ONB-02 | Path selection | User chooses Find Work / Hire Someone / Explore First | Must | Selection sets initial role but is switchable later (FR-PRO-03) |

## 13. Worker & Hirer Profiles

| ID | Requirement | Description | Priority | Acceptance Criteria |
|---|---|---|---|---|
| FR-PRO-01 | Worker profile creation | Profession, location, experience, availability (required); bio, photo, expected rate (optional) | Must | Visible in search once profession + location are set, even if optional fields are empty |
| FR-PRO-02 | Casual Hirer profile | Minimal profile: name, photo, location | Must | No verification step required to post a job request |
| FR-PRO-03 | Role switching | A user can switch between Worker and Hirer roles | Must | No duplicate account created; both role-profiles persist under one User |
| FR-PRO-04 | Business Hirer tier | Company details + verification | Won't | Deferred until a manual or paid verification process is viable |
| FR-PRO-05 | Profile edit anytime | All profile fields editable post-creation | Must | Changes reflected in search results within 60 seconds |

## 14. Job Discovery

| ID | Requirement | Description | Priority | Acceptance Criteria |
|---|---|---|---|---|
| FR-DIS-01 | Map view | Workers shown as pins based on last-known location | Must | Uses OpenStreetMap tiles via flutter_map — no paid Maps API key required |
| FR-DIS-02 | List view | Same results as a sortable/filterable list | Must | Toggle between map/list without re-querying |
| FR-DIS-03 | Distance calculation | Distance from hirer to worker shown in km | Must | Computed via Haversine formula from stored lat/lng — no paid geocoding/distance API |
| FR-DIS-04 | Filters | Filter by profession, rating, distance | Should | Profession and distance must work at MVP; rating filter can slip |
| FR-DIS-05 | Search by keyword | Free-text search across profession/bio | Could | Simple ILIKE/text match is sufficient at MVP scale |

## 15. Job Request Lifecycle

| ID | Requirement | Description | Priority | Acceptance Criteria |
|---|---|---|---|---|
| FR-JOB-01 | Create job request | Hirer specifies what's needed, budget, timeframe, location | Must | Request stored with status "pending" |
| FR-JOB-02 | Accept / Reject / Counter | Worker responds to a pending request | Must | Countering a budget creates a new proposed amount the hirer can accept or further counter |
| FR-JOB-03 | Status tracking | Request moves pending → accepted → in progress → completed/cancelled | Must | Both parties see the same status on next poll/refresh |
| FR-JOB-04 | Mutual completion confirmation | Both hirer and worker must mark a job "done" before rating unlocks | Must | Rating prompt (FR-RAT-01) only appears after both confirmations exist |
| FR-JOB-05 | Cancellation | Either party can cancel before completion | Should | Cancelled requests logged with which party cancelled and when |

## 16. In-App Messaging

| ID | Requirement | Description | Priority | Acceptance Criteria |
|---|---|---|---|---|
| FR-MSG-01 | Job-scoped message thread | A thread exists per job request between the two parties | Should | Thread created automatically on FR-JOB-01 |
| FR-MSG-02 | Polling-based delivery | New messages appear via short client-side polling | Should | Poll interval 5–10s; no persistent WebSocket dependency, compatible with free serverless hosting |
| FR-MSG-03 | Message history | Full thread history persists and is retrievable | Should | Standard paginated fetch, no retention limit at MVP scale |

## 17. Ratings & Reviews

| ID | Requirement | Description | Priority | Acceptance Criteria |
|---|---|---|---|---|
| FR-RAT-01 | Two-way rating prompt | Both parties rate each other after mutual completion (FR-JOB-04) | Must | 1–5 stars + optional text comment |
| FR-RAT-02 | Rating aggregation | Average rating shown on profile, used in list sort order | Must | Recalculated on each new rating; visible on next fetch |
| FR-RAT-03 | Anomaly flagging | Unusual rating patterns flagged for admin review | Could | Simple threshold rule sufficient at MVP scale — no ML needed |

## 18. Notifications

| ID | Requirement | Description | Priority | Acceptance Criteria |
|---|---|---|---|---|
| FR-NOT-01 | In-app notification center | List of past events (new request, status change, new message) | Should | Persisted server-side, marked read/unread |
| FR-NOT-02 | Android push (FCM) | Push notification on new request/status change | Should | FCM is free; iOS push (APNs) deferred to Phase 2 per FR-AUTH-04 gating |

## 19. Admin

| ID | Requirement | Description | Priority | Acceptance Criteria |
|---|---|---|---|---|
| FR-ADM-01 | Report/flag a user | Either party can report the other from a job thread | Should | Report stored with reason + reference to the job request |
| FR-ADM-02 | Suspend account | Admin can suspend a flagged account | Should | Suspended users can't create/accept new job requests; existing data preserved |
| FR-ADM-03 | Admin view (minimal) | Simple internal-only screen or API listing reports and users | Could | A basic authenticated internal route is enough — no full dashboard required |

## 20. Non-Functional Requirements

**Performance**
- Discovery (map/list) results returned within 2 seconds on a typical mobile connection.
- Free-tier hosting cold-start delays accepted as an MVP tradeoff (Section 8).

**Security**
- Passwords never touch the app's own database — handled entirely by Firebase Auth.
- All traffic over HTTPS (default on Vercel/Render).

**Privacy & Compliance**
- Data minimization: only collect fields a shipped feature actually uses.
- NDPR-aware handling of location and profile data from day one; a simple "delete my account" endpoint is enough at MVP scale.

**Availability**
- No formal uptime SLA at MVP stage; free-tier hosting availability accepted as-is.

## 21. Data Model (High-Level Entities)

| Entity | Key Fields |
|---|---|
| User | id, email, auth_provider, created_at |
| Profile | user_id, active_role (worker/hirer), name, photo_url |
| WorkerDetails | profile_id, profession, experience_level, availability, bio, expected_rate, avg_rating |
| HirerDetails | profile_id, location_label |
| Location | user_id, lat, lng, updated_at |
| JobRequest | id, hirer_id, worker_id, description, budget, timeframe, status, created_at |
| JobStatusEvent | job_request_id, status, changed_by, changed_at |
| Message | id, job_request_id, sender_id, body, sent_at |
| Rating | id, job_request_id, rater_id, ratee_id, stars, comment, created_at |
| Report | id, reporter_id, reported_id, job_request_id, reason, created_at |
| Notification | id, user_id, type, payload, read, created_at |

## 22. Platform Permissions

| Feature | iOS | Android |
|---|---|---|
| Map / Discovery | Location (When In Use) | ACCESS_FINE_LOCATION |
| Push Notifications | Deferred — Phase 2 | POST_NOTIFICATIONS |
| Profile photo | Photo Library | READ_MEDIA_IMAGES |

## 23. Third-Party Integrations

| Integration | MVP choice | Cost |
|---|---|---|
| Auth | Firebase Auth (Google + Email) | Free |
| Maps | flutter_map + OpenStreetMap tiles | Free, no API key |
| Database | Supabase (Postgres + PostGIS) free tier | Free |
| Backend hosting | Render or Vercel free tier | Free |
| Push (Android) | Firebase Cloud Messaging | Free |
| Payments | Deferred — Phase 2 Paystack/Flutterwave | Requires business registration |
| SMS/OTP | Deferred — Phase 2 Termii/Africa's Talking | Paid |

## 24. Phase 2 Roadmap

Unlocked by funding/registration:
- In-app payments with escrow-style hold-until-completion, platform fee capture
- Business Hirer tier with company verification
- iOS distribution + Apple Sign-In
- Phone/OTP authentication
- Real-time chat and live GPS tracking on upgraded (paid) infra
- Formal KYC/ID verification for workers

## 25. Compliance Notes

- No payment handling at MVP means no PCI-adjacent concerns yet — revisit before Phase 2.
- Location and profile data should still follow NDPR data-minimization principles even before formal company registration; retrofit is harder than building it in from the start.

---

*End of document — Flopex PRD + FRD v1.0*
