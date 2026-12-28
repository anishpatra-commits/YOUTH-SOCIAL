# Changelog

All notable changes to **ProofCraft** are documented in this file following [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) conventions.

## [2.1.0] — 2026-12-05

### Added
- **Android 17 Expressive Scroll Physics (`src/components/ScrollReveal.tsx`, `src/index.css`):**
  - Scroll-compacting Fluid Cloud navigation dock (`.liquid-glass-dock-scrolled` on `scrollY > 36`).
  - Subtle vertical ambient aurora wallpaper parallax (`useScroll` + `useTransform` in `DynamicWallpaper.tsx`).
  - Staggered spring card entrances (`ScrollReveal`, `ScrollStaggerGroup`, `ScrollStaggerItem`) decoupled from `<LiquidGlassSurface>` pointer 3D tilt, plus top hairline `ScrollProgressBar` and full `prefers-reduced-motion` support.
- **Enterprise Documentation & Repository Governance:**
  - Added comprehensive `README.md`, `SECURITY.md`, `CONTRIBUTING.md`, `src/README.md`, `CODE_OF_CONDUCT.md`, `LICENSE` (MIT), GitHub Actions CI (`ci.yml`), and Issue/PR templates.
- **Free-Tier Model Resilience (`src/server/geminiService.ts`):**
  - Added `createInteractionWithFallback` (`gemini-4-hydrogen` → `gemini-3.5-flash-lite` → `gemini-3.1-flash-lite`) preserving `v1beta` and `store: false`, plus `decisionsAi` fallback in `gradeOralDefense`.
- **Server-Side Image Privacy:**
  - Extended `stripImageMetadataServerSide` across `runSafetyShield`, `generateStudyAssessment`, and `extractConceptsForOralDefense`.

### Fixed
- Upgraded `esbuild` dependency (`^0.28.0`) for clean Vite 8 install and replaced `__dirname` with `import.meta.dirname` in `vite.config.ts`.
- Loaded `.env.local` with override in `server.ts`.
- Added Nodemailer transport timeouts (`linkService.ts`) and switched non-existent Firestore doc lookups (`parent_links`, `school_links`, `discover_progress`, `discover_reactions`, seeded `projects`, and `study_sessions` retries) to safe owner/state queries + `resource == null` prefix guards in `firestore.rules`.
- Resolved `<LiquidGlassSurface>` wrapper layout stretching via `contentClassName`, elevated header theme toggle z-index, enabled immediate Demo Teen telemetry updates, and fixed mobile `390x844` Discover pill & header overflow.

## [2.0.0] — 2026-12-04

### Added
- Initial ProofCraft v2.0 platform with Liquid Glass design system, Study Proof Studio, 90s Live Voice Defense, Possibility Deck, Constellation Knowledge Graph, 365-Day Proof Grid, Safe Circles, Co-Op Focus Rooms, Parent Trust Hub, and School Portal.
