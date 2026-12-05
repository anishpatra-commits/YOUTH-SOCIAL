# `src/` Architecture Guide

This folder houses the ProofCraft React client, Tailwind v4 design system, Firebase storage helpers, and server-side domain services.

---

## Folder Breakdown

| Directory | Responsibility | Runs On |
| :--- | :--- | :--- |
| `src/App.tsx`, `src/main.tsx`, `src/index.css` | Application shell, Fluid Cloud navigation dock, role preview switching, Liquid Glass CSS tokens, Obsidian/Daylight styling | Browser |
| `src/context/` | `AuthContext` (Google Sign-In + onboarding lock) & `ThemeContext` (Obsidian dark default / Daylight light) | Browser |
| `src/components/` | Feature workspaces, modals, Constellation visualizer, Proof Grid heatmap, `<LiquidGlassSurface>`, `<ScrollReveal>` | Browser |
| `src/lib/` | Client Firebase wrappers, client-side EXIF stripping (`exifStrip.ts`), and domain storage helpers (`studyStorage.ts`, `sprint2Storage.ts`, `sprint3Storage.ts`, `statsStorage.ts`, `linkStorage.ts`) | Browser |
| `src/data/` | Curated Possibility Deck starter data (`possibilityDeck.ts`) | Browser |
| `src/server/` | Express API domain handlers (`geminiService.ts`, `linkService.ts`, `statsService.ts`) invoked exclusively by [../server.ts](../server.ts) | Node.js Server |

---

## Important Conventions

1. **Client vs. Server Separation:** Nothing inside `src/components/`, `src/context/`, or `src/lib/` may import from `src/server/`. All Gemini calls, OTP hashing/SMTP delivery, and streak mutations cross `/api/*` or `/ws/live-defense` authenticated with Firebase ID tokens.
2. **Scroll vs. Tilt Composition:** When adding scroll reveal motion to interactive cards, wrap the outside with `<ScrollReveal>` or `<ScrollStaggerItem>` and keep `<LiquidGlassSurface>`'s `contentClassName` prop for internal flex/grid layouts so pointer 3D tilt and scroll transforms stay on separate DOM elements.
3. **Calm Focus Zones:** Keep active quiz flows (`StudyProofStudio.tsx`), the 90s oral timer (`LiveOralDefenseModal.tsx`), the interactive `ConstellationView.tsx` canvas, and Co-Op Focus Rooms (`CirclesView.tsx`) free of scroll animations.
