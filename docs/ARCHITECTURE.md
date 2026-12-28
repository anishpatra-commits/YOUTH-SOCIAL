# ProofCraft — System Architecture & Engineering Design

> Technical architecture specification covering trust boundaries, Gemini `v1beta` pipelines, cryptographic milestone verification, resilient degradation chains, and performance engineering.

---

## 1. High-Level Trust Boundary Architecture

ProofCraft separates untrusted browser execution from privileged AI synthesis, cryptographic OTP generation, metadata sanitization, and server-verified progress telemetry.

```mermaid
flowchart TB
    subgraph Browser["Client Browser (React 19 · Vite 8 · Liquid Glass UI)"]
        UI["Workspace Shell & Lazy Feature Modules"]
        EXIF_C["Client Pre-Upload EXIF Strip (exifStrip.ts)"]
        FB_SDK["Firebase Auth & Scoped Firestore Queries"]
    end

    subgraph Server["Node.js API & Realtime Gateway (server.ts)"]
        AUTH["Firebase Bearer Token Verifier"]
        AI_SVC["Gemini Service (v1beta · store: false)"]
        EXIF_S["Server Binary Stripper (JPEG / PNG / WebP)"]
        SVG_S["SVG Allowlist & XSS Sanitizer"]
        LINK_SVC["OTP Challenge & SMTP / In-App Inbox"]
        STATS_SVC["Streak & Rest-Shield Reconciliation"]
        WS["WebSocket Bridge (/ws/live-defense)"]
    end

    subgraph External["Managed Cloud Services"]
        GEMINI["Google Gemini API (v1beta Free Tier)"]
        FIRESTORE["Cloud Firestore + firestore.rules"]
        SMTP["Nodemailer SMTP (Optional)"]
    end

    UI --> EXIF_C --> AUTH
    UI <--> FB_SDK <--> FIRESTORE
    UI <-->|WSS Audio/Text| WS <--> GEMINI
    AUTH --> AI_SVC --> EXIF_S --> GEMINI
    AI_SVC --> SVG_S
    AUTH --> LINK_SVC --> SMTP
    LINK_SVC -->|Caller ID Token| FIRESTORE
    STATS_SVC -->|Caller ID Token| FIRESTORE
```

---

## 2. Cryptographic Verification Pipeline (Study Proof -> `/verify/:hash`)

Every verified achievement passes through grounded extraction, assessment, optional 90-second live defense, SVG sanitization, and deterministic SHA-256 minting before becoming publicly verifiable without exposing PII.

```mermaid
sequenceDiagram
    actor Teen as Student (14–17)
    participant Client as StudyProofStudio
    participant API as Express + Gemini Service
    participant DB as Cloud Firestore (Rules-Gated)
    actor Verifier as Public / Recruiter (/verify/:hash)

    Teen->>Client: Paste notes or upload Photo / PDF
    Client->>API: POST /api/study-proof/generate (Bearer Token)
    API->>API: Strip EXIF/GPS binary segments (JPEG/PNG/WebP)
    API->>Gemini: Interactions create (v1beta, store: false)
    API-->>Client: Concept-tagged Grounded Quiz

    Teen->>Client: Submit answers (Recovery pass if missed)
    opt Optional 90s Voice Defense
        Client->>API: WS /ws/live-defense (gemini-4-live or typed fallback)
        API->>API: Grade transcript via gemini-decision-1
    end

    Client->>API: POST /api/achievements/mint-badge
    API->>API: Generate Crest + sanitizeCrestSvg() + SHA-256 hash
    API->>DB: Write verified milestone & anonymized verified_passports/{hash}

    Verifier->>Client: Open /verify/{sha256_hash}
    Client->>DB: get /verified_passports/{hash} (list: false)
    DB-->>Verifier: Crest SVG + Mastery Score + Verification Tier (Zero PII)
```

---

## 3. Core Data Model & Ownership Boundaries

```mermaid
erDiagram
    USERS ||--o{ STUDY_SESSIONS : owns
    USERS ||--|| USER_STATS : "server-only stats"
    USERS ||--o{ KNOWLEDGE_NODES : builds
    USERS ||--o{ GOALS : "forks paths"
    STUDY_SESSIONS ||--o| ACHIEVEMENTS : "unlocks when demonstrated"
    ACHIEVEMENTS ||--o| VERIFIED_PASSPORTS : "publishes anonymized hash"
    LINK_VERIFICATIONS ||--o| PARENT_LINKS : "unlocks on OTP match"
    LINK_VERIFICATIONS ||--o| SCHOOL_LINKS : "unlocks on OTP match"
    PARENT_LINKS ||--o{ LINKED_STUDENT_SNAPSHOTS : "grants read access"
```

---

## 4. Resilience & Graceful Degradation

To guarantee zero hard crashes under free-tier quotas, missing optional secrets, or restricted headless browsers, every critical external dependency has a deterministic fallback path:

| Subsystem | Primary Path | Fallback Path | Privacy Invariant Preserved |
| :--- | :--- | :--- | :--- |
| **Quiz & Crest Synthesis** | `gemini-4-hydrogen` (`v1beta`) | `gemini-3.5-flash-lite` -> `gemini-3.1-flash-lite` on `429`/`404` | `store: false` on every interaction |
| **90s Live Defense** | `/ws/live-defense` (`gemini-4-live` PCM mic) | In-modal typed defense -> `gemini-decision-1` grading | Same scoring rubric & server ownership check |
| **Parent / School OTP** | Nodemailer SMTP 6-digit email | In-app **Link Requests** bell inbox (zero crash) | Salted double-SHA-256 OTP (`10m` TTL, `5` tries max) |
| **Firestore Doc Existence** | Prefix-guarded `get` (`resource == null`) | Owner-scoped `where('owner_id', '==', uid)` (`allow list`) | Zero cross-user reads or client permission errors |

---

## 5. Frontend Performance & UI Physics

- **Route & Feature Code Splitting (`React.lazy` + Rolldown `manualChunks`):**
  - Entry application chunk reduced by **94.4%** (`1,259.48 kB` single bundle -> **`70.53 kB`** / `21.50 kB` gzipped entry chunk).
  - Vendor bundles split into `vendor-react`, `vendor-motion`, `vendor-icons`, `vendor-firebase-core`, and `vendor-firestore` so **all production chunks stay below 430 kB** with zero bundler warnings.
- **Scroll vs. Tilt Isolation:**
  - Outer containers (`ScrollReveal`, `ScrollStaggerGroup`, `DynamicWallpaper`) handle scroll parallax and damped spring reveals (`useReducedMotion()` respected).
  - Inner `<LiquidGlassSurface>` nodes isolate pointer-driven 3D `rotateX`/`rotateY` tilt and tap ripples so transforms never overwrite each other.
  - Active learner focus zones (`StudyProofStudio` quiz, `LiveOralDefenseModal` 90s timer, `ConstellationView` canvas, and `CirclesView` Co-Op rooms) remain completely free of scroll animations.
