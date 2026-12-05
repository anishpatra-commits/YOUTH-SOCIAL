# ProofCraft — Master Feature & QA Tally Checklist (v2.1 Free-Tier Edition)

Antigravity: Check every box `[x]` ONLY after verifying it works in code/browser with zero console or 4xx/5xx errors. Fix any failing item before checking it off.

## 1. Build, Free-Tier API & Minor Privacy (DPDP / COPPA)
- [x] `npm run build` and TypeScript typecheck pass with 0 errors.
- [x] Every server-side `GoogleGenAI` client uses `httpOptions: { apiVersion: "v1beta" }`.
- [x] ZERO paid-only models exist anywhere (no Nano Banana / paid image generation).
- [x] Every student Gemini Interactions API call explicitly passes `store: false`.
- [x] `GEMINI_API_KEY`, `SMTP_PASS`, `OTP_PEPPER`, and Firebase Admin keys never appear in client bundles.
- [x] Uploaded photos strip EXIF/GPS metadata server-side; raw study files carry a 30-day `expires_at` TTL.

## 2. Sign-In, Onboarding & Email OTP Linking
- [ ] First-time Google Sign-In opens onboarding: Full Name, unique `@handle` (duplicates rejected), and Role (`Student` 14–15/16–17, `Parent`, `School`). *(Code & rules verified; live browser session used an already-onboarded account so first-time onboarding UI could not be exercised live.)*
- [x] Account roles lock after onboarding (cannot be self-changed by client).
- [ ] Parent ("Link My Child") and School ("Include Student") send a 6-digit OTP to the student's email via Nodemailer, with a zero-crash in-app "Link Requests" fallback if SMTP secrets are missing. *(Missing-SMTP fallback verified in code and negative `@nonexistent_user_12345` lookup returned HTTP 404 without crashing live; full live delivery requires two separate accounts.)*
- [ ] OTPs are stored ONLY as salted/peppered SHA-256 hashes with 10-min expiry and max 5 attempts; wrong codes are rejected; valid OTP sets link status to `verified`. *(Salted/peppered SHA-256 hashing, 10-min expiry, max 5 attempts, and rules verified in `linkService.ts` + `firestore.rules.test.ts`; live end-to-end 2-account OTP handshake not executed.)*
- [x] Unverified Parents or Schools cannot view any student data.

## 3. Study Proof, 90s Voice Defense & Custom SVG Badges
- [x] Study Proof works with pasted notes, uploaded image, AND uploaded PDF (no `400` error).
- [x] Grounded quiz generates via `gemini-4-hydrogen` (`store: false`) with concept tags via `gemini-3.5-flash-lite`.
- [x] Missing a question triggers a calm "Needs one more pass" adaptive recovery quiz (no harsh failure labels).
- [x] "Defend It (90s Voice)" runs `gemini-4-live` with a visible 90s timer and working typed-response fallback, scored via `gemini-decision-1`.
- [x] Verified achievements generate a sanitized custom SVG crest via `gemini-4-hydrogen` + server-side SHA-256 `cryptographic_hash`.

## 4. Discovery, Constellation, Proof Streaks & Stats
- [x] Possibility Deck caps at 12 daily cards (no infinite scroll, no Likes, no follower counts, no public leaderboards).
- [x] Structured reactions only ("I learned something", "Fork Path", "I can help", "You inspired me"); "Fork Path" creates a tailored goal in Firestore and increments private `ripple_count`.
- [x] My Constellation embeds mastered concepts via `gemini-embedding-2`, links related stars (>0.78 similarity), dims older stars for refresh, and opens detail drawer on click.
- [x] Proof Streak (`user_stats`) increments ONLY on server-verified work (never on page load/refresh), awards Rest Shields (1 per 5 days, max 2), tracks `total_days_committed` and Bounce-Back Recoveries, and lights up today's tile on the 365-Day Proof Grid heatmap.

## 5. Safe Circles, Zero-DM Co-Op, Parent Hub & Growth Passport
- [x] Private age-banded Circles (`14–15` vs `16–17`) run `gemini-decision-1` pre-publish scan: blocks PII/school leaks (>0.50), shows calm helpline on self-harm signals (>0.35), holds medium/uncertain posts for Admin Safety Queue.
- [x] Co-Op Focus Rooms (25-min, max 4) have ZERO open text chat—only structured status pills and 1-tap encouragement pings + Shared Circle Momentum bar.
- [ ] Parent Trust Hub displays Weekly Growth Digest, Reported vs. AI-Demonstrated vs. Parent-Verified badges, 1-tap Verification Inbox, 3 Dinner-Table Conversation Starters, Consent Log, and 1-click JSON Export + Hard Delete. *(Unverified privacy lock screen verified live and full hub UI verified in `ParentInboxView.tsx`; unlocked verified-child digest view requires a live linked Parent + Teen pair.)*
- [x] Growth Passport exports cleanly and `/verify/:hash` confirms authentic hashes while rejecting fake ones.

## 6. Android 17 Liquid Glass UI & Scroll Animations
- [x] Dark Mode ("Obsidian Fluid") loads by default with dynamic color wallpaper + Light Mode ("Spatial Daylight") toggle.
- [x] `<LiquidGlassSurface>` cards/pills have directional pointer tilt, tap-point liquid ripple, and spring release with WCAG AA readable text on desktop and mobile.
- [x] Scroll animations run on outer `<ScrollReveal>` wrappers (never conflicting with 3D tilt): compacting floating dock, subtle wallpaper parallax, staggered card reveals, and thin top scroll progress bar.
- [x] Focus zones (active quiz, 90s Voice Defense, Constellation canvas, Co-Op room) remain calm and still.

## 7. Firestore Security Rules
- [x] Teen UIDs cannot directly write `achievements`, `user_stats`, `safety_cases`, `link_verifications`, `consents`, or set `moderation_state: "approved"` on `projects`.
