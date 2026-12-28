<div align="center">

# ProofCraft

**Privacy-First Social Learning Studio, Verified Mastery Constellation & Parent Trust Hub for Teens (Ages 14–17)**

Built with **React 19**, **TypeScript**, **Vite 8**, **Tailwind CSS v4**, **Motion**, **Express + WebSockets**, **Firebase Firestore**, and the **Google Gemini Interactions & Live APIs** in an **Android 17 Material 3 Expressive Liquid Glass UI**.

[![CI](https://github.com/anishpatra-commits/YOUTH-SOCIAL/actions/workflows/ci.yml/badge.svg)](https://github.com/anishpatra-commits/YOUTH-SOCIAL/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-10B981?style=flat-square)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-7.x-3178C6?style=flat-square&logo=typescript&logoColor=white)](#tech-stack)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)](#tech-stack)
[![Firebase](https://img.shields.io/badge/Firebase-Firestore_%26_Auth-FFCA28?style=flat-square&logo=firebase&logoColor=black)](#security--minor-privacy-dpdp--coppa)
[![Gemini API](https://img.shields.io/badge/Gemini-v1beta_Free_Tier-4285F4?style=flat-square&logo=google&logoColor=white)](#system-architecture)

[Screenshots](#visual-showcase) · [Features](#core-features) · [Architecture](docs/ARCHITECTURE.md) · [Benchmarks](#engineering-benchmarks) · [Quick Start](#getting-started-local-setup) · [Docker](#docker-production-build) · [Security](SECURITY.md) · [Changelog](CHANGELOG.md)

</div>

---

## Visual Showcase

| Obsidian Fluid (Default Dark UI) | Spatial Daylight (Light Glass UI) |
| :---: | :---: |
| ![Obsidian Fluid Landing & Verified Concept Graph](docs/screenshots/hero-obsidian-dark.png) | ![Spatial Daylight Landing Theme](docs/screenshots/hero-spatial-light.png) |

| 90s Live Voice Defense (`gemini-4-live`) | Public Cryptographic Verification (`/verify/:hash`) |
| :---: | :---: |
| ![90-Second Oral Defense Studio](docs/screenshots/live-oral-defense.png) | ![SHA-256 Proof Crest Public Verification](docs/screenshots/cryptographic-verify.png) |

| Bounded 12-Card Possibility Deck | Pre-Publish PII Safety Shield |
| :---: | :---: |
| ![Possibility Deck with Structured Reactions](docs/screenshots/possibility-deck.png) | ![Circles Safety Shield Blocking School/Phone Leaks](docs/screenshots/safety-shield.png) |

---

## Engineering Benchmarks

| Engineering Metric | Measured Result |
| :--- | :--- |
| **Entry JS Bundle (Vite 8 / Rolldown)** | **`70.53 kB`** (`21.50 kB` gzipped) — **94.4% smaller** than initial `1,259.48 kB` monolith; `0` chunk size warnings |
| **Automated Test Coverage** | **`29`** Firestore Security Rules & adversarial vectors + **`29`** unit/API integration tests (`npm test`) |
| **Client Secret Exposure** | **`0` leaks** enforced automatically in CI across `dist/` |
| **Runtime Resilience** | Automatic `gemini-4-hydrogen` → `3.5-flash-lite` → `3.1-flash-lite` quota fallback + SMTP-free in-app OTP inbox |

---

## Why ProofCraft?

Traditional social apps optimize for infinite feeds, follower counts, and public likes. **ProofCraft** flips that model for learners aged **14–17**:

- **Proof over vanity:** Every milestone comes from grounded comprehension quizzes or a **90-second Live Voice Defense**, minted into a server-verified **SHA-256 Proof Artifact** with a custom generated SVG crest.
- **Anti-addiction design:** Daily discovery caps at **12 cards** with structured growth reactions (*I learned something*, *Fork Path*, *I can help*, *You inspired me*), zero likes, zero follower counts, and zero open DMs.
- **Privacy by architecture:** Student Gemini calls run server-side with `store: false`, photos strip EXIF/GPS metadata server-side, raw study artifacts carry a 30-day TTL, and Parent/School views stay cryptographically & rule-locked until verified via a 6-digit OTP link.

---

## Core Features

### 1. Study Proof Studio & 90s Live Voice Defense
- **Multimodal Grounded Input:** Upload study **notes**, **images** (with client & server EXIF/GPS metadata stripping), or **PDFs**.
- **Adaptive Grounded Assessment:** Generates concept-tagged quizzes without leaking raw keys to the client. Missing questions trigger a calm **"Needs one more pass"** recovery quiz rather than punitive scoring.
- **90-Second Oral Defense (`/ws/live-defense`):** Supports real-time voice sessions via `gemini-4-live` with a visible 90s timer and a **typed-response fallback**, scored server-side via `gemini-decision-1`.
- **Verifiable SVG Crests & `/verify/:hash`:** Verified mastery mints a sanitized custom SVG Proof Artifact crest alongside a server-computed SHA-256 `cryptographic_hash` verifiable publicly at `/verify/:hash`.

### 2. Possibility Deck & My Constellation
- **Curated 12-Card Daily Deck:** Bounded exploration without infinite scroll or algorithmic outrage feeds.
- **Structured Actions:** **"Fork Path"** generates tailored next milestones in Firestore and increments private `ripple_count`.
- **Semantic Knowledge Graph:** Embeds mastered concepts (`gemini-embedding-2`), connects related stars (`> 0.78` similarity), dims older nodes for spaced-repetition review, opens detailed mastery drawers, and exports a shareable **Growth Passport**.

### 3. Server-Verified Proof Streaks & 365-Day Proof Grid
- **Integrity-First Telemetry:** `user_stats` (`current_streak`, `total_days_committed`, `bounce_back_recoveries`, `rest_shields`) mutates **only** via server verification endpoints—opening or refreshing the app never inflates streaks.
- **Balanced Consistency Mechanics:** Awards Rest Shields (`1` per `5` active days, max `2`), celebrates Bounce-Back Recoveries after missed days, and lights up daily activity on an interactive **365-Day Proof Grid** heatmap.

### 4. Age-Banded Safe Circles & Zero-DM Co-Op Focus Rooms
- **Age Cohorts (`14–15` vs `16–17`):** Keeps peer spaces age-appropriate.
- **Pre-Publish Safety Shield (`gemini-decision-1`):** Blocks PII/school-name leaks (`> 0.50`), surfaces calm helpline support on self-harm signals (`> 0.35`), and routes medium-confidence items to the **Admin Safety Queue**.
- **Zero-DM 25-Min Co-Op Rooms:** Up to 4 learners collaborate using **structured status pills** and **1-tap encouragement pings** synced to a Shared Circle Momentum bar—no free-form chat boxes.

### 5. Parent Trust Hub & School Educator Portal
- **6-Digit OTP Linking:** Parents (*Link My Child*) and Schools (*Include Student*) send OTP codes via Nodemailer with automatic, zero-crash **in-app Link Requests fallback** when SMTP credentials are omitted.
- **Hard Privacy Isolation:** OTPs are stored exclusively as salted/peppered SHA-256 hashes (`10`-minute expiry, `5`-attempt cap). Unverified accounts cannot read any teen data.
- **Transparency & Data Ownership:** Unlocks Weekly Growth Digests, Reported vs. AI-Demonstrated vs. Parent-Verified badges, 3 Dinner-Table Conversation Starters, Consent Logs, and 1-click **JSON Export / Hard Delete**.

### 6. Android 17 Liquid Glass UI & Expressive Motion
- **Obsidian Fluid (Default Dark)** & **Spatial Daylight (Light)** theme toggle with dynamic aurora ambient gradients.
- **`<LiquidGlassSurface>` Physics:** Pointer-driven 3D tilt, tap-origin liquid ripples, and spring release isolated from scroll transforms.
- **Purposeful Scroll Motion (`<ScrollReveal>`):** Scroll-compacting Fluid Cloud navigation dock (`scrollY > 36`), subtle wallpaper orb parallax (`15–25%` drift), staggered card reveals, and a top hairline `ScrollProgressBar`—while keeping active quizzes, Voice Defense, Constellation canvas, and Co-Op Focus Rooms completely calm.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19 (`19.0.1`), TypeScript (`^7.0.2`), Vite (`^8.3.0`), Tailwind CSS v4 (`^4.3.3`), Motion (`^12.23.24`), Lucide Icons (`^0.546.0`) |
| **Backend & Realtime** | Node.js, Express (`^4.21.2`), `tsx` (`^4.21.0`), `ws` WebSocket Server (`^8.23.1`), Nodemailer (`^10.6.3`), `dotenv` |
| **Database & Auth** | Firebase Authentication (Google Sign-In) & Cloud Firestore (`^13.4.0`) with strict security rules |
| **AI (Gemini `v1beta`)** | `@google/genai` (`^3.7.0`) — `gemini-4-hydrogen` (with automatic `gemini-3.5-flash-lite` / `gemini-3.1-flash-lite` fallback), `gemini-4-live`, `gemini-decision-1`, `gemini-embedding-2` |

---

## System Architecture

```mermaid
flowchart LR
    Client["React 19 + Liquid Glass UI (Vite 8)"] -->|Firebase ID Token + EXIF-Stripped Input| API["Express API & WS Server (server.ts)"]
    Client -->|Scoped Queries & Auth| Rules["Cloud Firestore + firestore.rules"]
    API -->|v1beta store: false + Fallback Chain| Gemini["Gemini Interactions, Live & Embeddings"]
    API -->|Salted SHA-256 OTP| Mail["Nodemailer SMTP / In-App Link Inbox"]
    API -->|Caller-Scoped Token| Rules
```

---

## Architecture & Directory Structure

```text
proofcraft/
├── server.ts                          # Express API + WebSocket server (/ws/live-defense) + Vite/dist serving
├── firestore.rules                    # Strict Firestore RBAC, ownership, schema & state-machine enforcement
├── firestore.rules.test.ts            # Rules & adversarial payload test suite
├── security_spec.md                   # Data invariants & the "Dirty Dozen" threat test cases
├── firebase-applet-config.json        # Public Firebase web client project configuration
├── firebase-blueprint.json            # Data schema & entity definitions
├── ProofCraft- Master Feature & QA.md # End-to-end feature & QA checklist
├── .env.example                       # Environment template (copy to .env.local for secrets)
└── src/
    ├── App.tsx                        # Root navigation shell, Fluid Cloud dock, Role previews & routing
    ├── index.css                      # Liquid Glass CSS tokens, Obsidian/Daylight palettes & scroll dock styles
    ├── context/
    │   ├── AuthContext.tsx            # Firebase Google Auth, role onboarding & redirect/popup handling
    │   └── ThemeContext.tsx           # Obsidian Fluid (dark default) / Spatial Daylight theme state
    ├── server/
    │   ├── geminiService.ts           # Server-side Gemini v1beta client, EXIF stripping, SVG sanitization & safety
    │   ├── linkService.ts             # Salted SHA-256 OTP linking, Nodemailer + in-app inbox fallback
    │   └── statsService.ts            # Server-verified streaks, Rest Shields & 365-day heatmap reconciliation
    ├── lib/
    │   ├── firebase.ts                # Firebase SDK initialization
    │   ├── exifStrip.ts               # Client-side pre-upload EXIF removal
    │   ├── studyStorage.ts            # Study sessions (30-day TTL) & achievement queries
    │   ├── sprint2Storage.ts          # Possibility Deck progress/reactions & Constellation persistence
    │   ├── sprint3Storage.ts          # Circles, Co-Op Focus Rooms & Safety Queue Firestore helpers
    │   ├── statsStorage.ts            # Client helpers for server-reconciled user_stats
    │   └── linkStorage.ts             # Client helpers for Parent/School linking & Link Requests inbox
    └── components/                    # UI Views, LiquidGlassSurface, ScrollReveal & Studio modals
```

> For module-by-module contributor notes inside `src/`, see [src/README.md](src/README.md).

---

## API Surface

All `/api/*` endpoints run through [server.ts](server.ts) and authenticate requests using the caller's Firebase ID token (`Authorization: Bearer <token>`):

| Endpoint | Method | Purpose |
| :--- | :--- | :--- |
| `/api/health` | `GET` | Server health & Gemini configuration status check |
| `/api/study-proof/generate` | `POST` | Generates grounded quiz questions from notes, image, or PDF (`store: false`) |
| `/api/study-proof/extract-concepts` | `POST` | Extracts concept tags & mastery structure |
| `/api/study-proof/grade` | `POST` | Grades study responses & triggers adaptive recovery passes |
| `/api/study-proof/oral-grade` | `POST` | Grades typed/oral defense responses via `gemini-decision-1` |
| `/ws/live-defense` | `WS` | Realtime 90s voice defense relay with `gemini-4-live` |
| `/api/achievements/mint-badge` | `POST` | Generates sanitized SVG Proof crest & SHA-256 `cryptographic_hash` |
| `/api/safety/check` | `POST` | Runs Safety Shield pre-publish scan on student artifacts |
| `/api/discover/fork` | `POST` | Forks a Possibility Deck card into personalized milestones + updates `ripple_count` |
| `/api/constellation/embed` | `POST` | Generates `gemini-embedding-2` vectors for Constellation links |
| `/api/circles/moderate` | `POST` | Pre-publish PII / self-harm / safety moderation for Circles |
| `/api/parent/conversation-starters` | `POST` | Generates 3 grounded dinner-table prompts for verified parents |
| `/api/stats/reconcile` | `POST` | Server-reconciles streaks, Rest Shields, and 365-day Proof Grid |
| `/api/stats/sync-portfolio` | `POST` | Syncs verified portfolio totals into `user_stats` |
| `/api/stats/coop-sprint-complete` | `POST` | Records completed 25-min Co-Op Focus Room sprints |
| `/api/stats/parent-verified` | `POST` | Records parent-verified milestone transitions |
| `/api/links/send-code` | `POST` | Generates salted/peppered SHA-256 OTP & sends email (or in-app fallback) |
| `/api/links/verify-code` | `POST` | Validates 6-digit OTP (10-min expiry, max 5 attempts) & activates link |
| `/api/links/respond` | `POST` | Lets a student approve/decline in-app Link Requests |

---

## Getting Started (Local Setup)

### Prerequisites
- **Node.js** `22.6+` (`>=22.6.0` recommended for native `--experimental-strip-types` test execution)
- A **Gemini API Key** from [Google AI Studio](https://aistudio.google.com/)
- A **Firebase project** with Google Sign-In enabled (`localhost` added under **Firebase Console → Authentication → Settings → Authorized domains**)

### 1. Clone & Install
```bash
git clone https://github.com/anishpatra-commits/YOUTH-SOCIAL.git
cd YOUTH-SOCIAL
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` into a local `.env.local` file (`.env*` is ignored by Git so your keys stay private):
```bash
cp .env.example .env.local
```

Edit `.env.local`:
```env
GEMINI_API_KEY="your_gemini_api_key_here"
APP_URL="http://localhost:3000"

# Optional SMTP settings (leave empty to use the built-in in-app Link Requests inbox)
SMTP_HOST=""
SMTP_PORT="587"
SMTP_USER=""
SMTP_PASS=""
SMTP_FROM="ProofCraft Verification <no-reply@proofcraft.app>"

# Optional server-side pepper for OTP hashing
OTP_PEPPER=""
```

### 3. Run the App
```bash
npm run dev
```
Open **http://localhost:3000/** in your browser.

---

### Docker Production Build

Build and run the multi-stage non-root container (`Dockerfile`) with `/api/health` readiness probes:

```bash
docker build -t proofcraft:2.1.0 .
docker run -d -p 3000:3000 --env-file .env.local --name proofcraft proofcraft:2.1.0
```

---

## Available Scripts & Quality Checks

| Command | Purpose |
| :--- | :--- |
| `npm run dev` | Starts Express API, WebSocket server, and Vite HMR middleware on port `3000` |
| `npm run build` | Compiles code-split production client assets into `dist/` |
| `npm run start` | Runs the production Express + static server on `PORT` (default `3000`) |
| `npm run lint` | Runs TypeScript type-checking (`tsc --noEmit`) |
| `npm run lint:rules` | Runs ESLint + Firebase Security Rules lint (`eslint .`) |
| `npm run test:rules` | Executes the Firestore Security Rules & adversarial payload test suite (`29` invariants) |
| `npm test` | Runs Firestore Rules tests + privacy, stats, and API integration tests (`node --test`) |
| `npm run check` | Full CI gate: `lint` + `lint:rules` + `test` + `build` |

---

## Security & Minor Privacy (DPDP / COPPA)

- Client bundles (`dist/`) contain **zero** server credentials (`GEMINI_API_KEY`, `SMTP_PASS`, `OTP_PEPPER`).
- Student Gemini calls explicitly pass `store: false` over `apiVersion: "v1beta"`.
- Uploaded photos are stripped of EXIF/GPS metadata both client-side and server-side, and raw study sessions carry a 30-day `expires_at` TTL.
- Read [SECURITY.md](SECURITY.md) and [security_spec.md](security_spec.md) for the complete security specification.

---

## Documentation, Governance & License

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Trust boundaries, sequence & ER diagrams, degradation matrix & bundle architecture
- [Dockerfile](Dockerfile) — Production multi-stage Node 24 container with non-root user & healthcheck
- [LICENSE](LICENSE) — MIT Open Source License
- [SECURITY.md](SECURITY.md) — Privacy model, secret management, and Firestore rule invariants
- [CONTRIBUTING.md](CONTRIBUTING.md) — Developer workflow, UI/motion constraints, and PR checklist
- [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) — Community Contributor Covenant v2.1
- [CHANGELOG.md](CHANGELOG.md) — Version history and release highlights
- [ProofCraft- Master Feature & QA.md](ProofCraft-%20Master%20Feature%20%26%20QA.md) — End-to-end feature & QA checklist
- [src/README.md](src/README.md) — Frontend & server code organization
