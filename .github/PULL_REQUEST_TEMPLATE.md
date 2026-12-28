## Summary

Describe the problem solved or feature added, and link any related issue.

## Type of Change

- [ ] Bug fix (non-breaking change addressing an issue)
- [ ] Feature (privacy-first capability or UI enhancement)
- [ ] Security / Firestore Rules hardening
- [ ] Documentation update

## Verification Checklist

- [ ] `npm run lint` (`tsc --noEmit`) passes with 0 errors
- [ ] `npm run lint:rules` (`eslint .`) passes with 0 errors
- [ ] `npm run test:rules` (`node --experimental-strip-types firestore.rules.test.ts`) passes
- [ ] `npm run build` succeeds and `dist/` contains zero server secrets
- [ ] Checked desktop (`1280x800`) and mobile (`390x844`) viewports in both Obsidian Dark and Daylight themes (if UI changed)
- [ ] Student Gemini calls retain `httpOptions: { apiVersion: "v1beta" }` and `store: false` (if AI code changed)
- [ ] Scroll animations stay outside `<LiquidGlassSurface>` 3D tilt wrappers and focus zones remain still (if motion changed)
