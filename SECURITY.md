# Security & Minor Privacy Policy

ProofCraft is designed for **teens aged 14–17**, their **parents/guardians**, and **schools**, with **DPDP / COPPA-aligned privacy invariants** enforced at both the API server and Cloud Firestore layers.

---

## 1. Secret Management Rules

- **Never commit `.env`, `.env.local`, or service-account JSON credentials.** `.gitignore` blocks `.env*` while keeping `.env.example` as a safe template.
- All `GEMINI_API_KEY`, `SMTP_PASS`, and `OTP_PEPPER` values live exclusively in the Node/Express runtime (`server.ts`, `src/server/*`) and never enter the Vite client bundle (`dist/`).
- [firebase-applet-config.json](firebase-applet-config.json) contains Firebase client configuration only; access control is enforced via **Firebase Auth ID tokens** and [firestore.rules](firestore.rules).

---

## 2. Minor Privacy & Data Lifecycle Controls

| Control | Enforcement Mechanism |
| :--- | :--- |
| **Zero Model Training Retention** | Student calls in `src/server/geminiService.ts` pass `store: false` over `apiVersion: 'v1beta'`. |
| **EXIF / GPS Metadata Stripping** | Uploaded photos strip EXIF/GPS segments client-side (`src/lib/exifStrip.ts`) and server-side (`stripImageMetadataServerSide` in `src/server/geminiService.ts`) prior to processing. |
| **30-Day Raw File TTL** | Raw study sessions store an `expires_at` Timestamp (`30` days from creation) in `src/lib/studyStorage.ts`. |
| **Pre-Publish Safety Shield** | Circle posts pass `gemini-decision-1` checks blocking PII/school leaks (`> 0.50`), providing calm helpline messaging on self-harm cues (`> 0.35`), and routing medium-risk content to Admin moderation. |
| **Zero-DM Co-Op Rooms** | Peer focus rooms exclude free-form chat entirely, permitting only structured status pills and 1-tap pings. |
| **Parent Data Ownership** | Verified parents can export child records in JSON or execute a 1-click Hard Delete flow from Parent Trust Hub. |

---

## 3. Parent / School Linking & OTP Cryptography

- **Preimage Hashing:** 6-digit verification codes are never persisted in plaintext; `src/server/linkService.ts` stores salted/peppered **SHA-256 hashes** only.
- **Brute-Force Protection:** OTP challenges expire in **10 minutes** and lock after **5 failed attempts**.
- **Strict Access Gate:** Unverified parent or school accounts cannot query or read teen telemetry, milestones, or study artifacts.
- **Graceful Fallback:** Missing SMTP credentials never fail open or expose student data—requests stay scoped inside the student's authenticated in-app **Link Requests** inbox.

---

## 4. Firestore Security Invariants

As codified in [firestore.rules](firestore.rules) and verified by [firestore.rules.test.ts](firestore.rules.test.ts) (see [security_spec.md](security_spec.md)):

- Teen UIDs cannot directly write/mutate `achievements`, `user_stats`, `safety_cases`, `link_verifications`, `consents`, or directly set `moderation_state: "approved"` on `projects`.
- Account roles (`student`, `parent`, `school`, `admin`) lock immediately after onboarding.
- Document timestamps (`created_at`, `updated_at`, `issued_at`, `verified_at`) and array bounds are validated against `request.time`.

---

## 5. Reporting a Vulnerability

If you discover a security or child-safety issue, **please do not open a public GitHub issue** with exploit steps. Contact the repository maintainer directly via GitHub private security advisory or email with reproduction details and affected file paths.
