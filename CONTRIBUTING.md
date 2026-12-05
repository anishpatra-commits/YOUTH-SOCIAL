# Contributing to ProofCraft

Thanks for helping build **ProofCraft**! Whether you are fixing a bug, refining the Liquid Glass UI, or improving safety & AI workflows, this guide walks you through our engineering standards.

---

## 1. Local Development Workflow

1. **Fork & Clone** the repository:
   ```bash
   git clone https://github.com/anishpatra-commits/YOUTH-SOCIAL.git
   cd YOUTH-SOCIAL
   npm install
   ```
2. **Set Up Local Env** (never commit `.env` or `.env.local`):
   ```bash
   cp .env.example .env.local
   ```
   Fill in `GEMINI_API_KEY` inside `.env.local`.
3. **Create a Feature Branch** before making changes:
   ```bash
   git checkout -b feat/your-feature-name
   ```
4. **Run the Dev Server:**
   ```bash
   npm run dev
   ```

---

## 2. Engineering & Architecture Rules

### AI, Privacy & Security
- **Keep secrets server-side:** Never expose `GEMINI_API_KEY`, `SMTP_PASS`, or `OTP_PEPPER` under `VITE_*` prefixes or import server modules into `src/components/` or `src/lib/`.
- **Minor Privacy (`store: false`):** Every Gemini Interactions API call serving a student workflow in `src/server/geminiService.ts` must initialize with `httpOptions: { apiVersion: 'v1beta' }` and pass `store: false`.
- **Free-Tier Models Only:** Do not introduce paid-only image/video generation models. Use sanitized SVG generation (`gemini-4-hydrogen` / fallback chain) for crests.
- **Firestore `getDoc` vs `query` Rule Awareness:** When checking a document ID that may not exist yet and whose `firestore.rules` `allow get` checks existing fields (`resource.data`), prefer `getDocs(query(..., where('owner_id', '==', uid)))` (`allow list`) or `resource == null` prefix guards to avoid client `PERMISSION_DENIED` console noise.

### Android 17 Liquid Glass & Scroll Motion Rules
- **Separate Scroll Motion from Pointer 3D Tilt:** Never attach Motion `useScroll` / `y` / `scale` transforms directly onto the DOM node performing `<LiquidGlassSurface>` 3D pointer tilt (`rotateX` / `rotateY`). Always wrap cards with an outer `<ScrollReveal>` from `src/components/ScrollReveal.tsx`.
- **GPU-Only Animation Properties:** Stick to `transform` and `opacity`, and honor `useReducedMotion()` / `@media (prefers-reduced-motion: reduce)`.
- **Keep Focus Zones Calm:** Do **not** wrap active quizzes (`StudyProofStudio`), the 90s Live Voice Defense timer (`LiveOralDefenseModal`), the Constellation interactive canvas (`ConstellationView`), or Co-Op Focus Rooms (`CirclesView`) in scroll-reveal animations.

---

## 3. Pre-PR Verification Checklist

Before opening a Pull Request, ensure all four checks pass cleanly with exit code `0`:

```bash
npm run lint
npx eslint .
node --experimental-strip-types firestore.rules.test.ts
npm run build
```

When modifying UI or responsive layouts, verify both **Desktop (`1280x800`)** and **Mobile (`390x844`)** viewports in both **Obsidian Fluid** (default dark) and **Spatial Daylight** (light) themes with zero horizontal overflow and zero console errors.
