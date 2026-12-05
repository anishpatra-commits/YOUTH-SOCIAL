import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react';

export type WallpaperMood =
  | 'landing'
  | 'discover'
  | 'studio'
  | 'progress'
  | 'constellation'
  | 'circles'
  | 'achievements'
  | 'parent'
  | 'school'
  | 'admin';

interface MoodPalette {
  orbA: string;
  orbB: string;
  orbC: string;
  orbD: string;
}

const MOOD_PALETTES: Record<WallpaperMood, MoodPalette> = {
  landing: {
    orbA: 'rgba(6, 182, 212, 0.34)',   // Electric Cyan
    orbB: 'rgba(59, 130, 246, 0.30)',  // Deep Cobalt
    orbC: 'rgba(139, 92, 246, 0.22)',  // Subtle Violet
    orbD: 'rgba(16, 185, 129, 0.22)',  // Emerald Teal
  },
  studio: {
    orbA: 'rgba(6, 182, 212, 0.38)',   // Electric Cyan
    orbB: 'rgba(59, 130, 246, 0.34)',  // Deep Cobalt
    orbC: 'rgba(14, 165, 233, 0.24)',
    orbD: 'rgba(16, 185, 129, 0.18)',
  },
  constellation: {
    orbA: 'rgba(99, 102, 241, 0.34)',  // Indigo
    orbB: 'rgba(245, 158, 11, 0.24)',  // Warm Gold
    orbC: 'rgba(139, 92, 246, 0.28)',  // Violet
    orbD: 'rgba(6, 182, 212, 0.22)',
  },
  circles: {
    orbA: 'rgba(16, 185, 129, 0.34)',  // Emerald Teal
    orbB: 'rgba(6, 182, 212, 0.30)',   // Electric Cyan
    orbC: 'rgba(59, 130, 246, 0.22)',
    orbD: 'rgba(20, 184, 166, 0.20)',
  },
  discover: {
    orbA: 'rgba(59, 130, 246, 0.34)',  // Cobalt
    orbB: 'rgba(139, 92, 246, 0.28)',  // Violet
    orbC: 'rgba(6, 182, 212, 0.26)',
    orbD: 'rgba(16, 185, 129, 0.18)',
  },
  progress: {
    orbA: 'rgba(245, 158, 11, 0.24)',  // Warm Amber
    orbB: 'rgba(6, 182, 212, 0.32)',   // Cyan
    orbC: 'rgba(16, 185, 129, 0.26)',  // Emerald
    orbD: 'rgba(59, 130, 246, 0.22)',
  },
  achievements: {
    orbA: 'rgba(245, 158, 11, 0.28)',  // Gold
    orbB: 'rgba(6, 182, 212, 0.28)',
    orbC: 'rgba(139, 92, 246, 0.22)',
    orbD: 'rgba(16, 185, 129, 0.22)',
  },
  parent: {
    orbA: 'rgba(245, 158, 11, 0.26)',  // Amber
    orbB: 'rgba(59, 130, 246, 0.28)',  // Cobalt
    orbC: 'rgba(6, 182, 212, 0.22)',
    orbD: 'rgba(16, 185, 129, 0.18)',
  },
  school: {
    orbA: 'rgba(16, 185, 129, 0.32)',  // Emerald
    orbB: 'rgba(59, 130, 246, 0.28)',  // Cobalt
    orbC: 'rgba(6, 182, 212, 0.22)',
    orbD: 'rgba(139, 92, 246, 0.16)',
  },
  admin: {
    orbA: 'rgba(99, 102, 241, 0.32)',  // Indigo
    orbB: 'rgba(59, 130, 246, 0.26)',
    orbC: 'rgba(245, 158, 11, 0.18)',
    orbD: 'rgba(6, 182, 212, 0.20)',
  },
};

export function DynamicWallpaper({ mood = 'landing' }: { mood?: WallpaperMood }) {
  const palette = MOOD_PALETTES[mood] ?? MOOD_PALETTES.landing;
  const prefersReducedMotion = useReducedMotion();
  const { scrollY } = useScroll();

  // Gentle 15-25% vertical parallax drift across 0..1200px scroll
  const yOrbA = useTransform(scrollY, [0, 1200], [0, -180]);
  const yOrbB = useTransform(scrollY, [0, 1200], [0, 240]);
  const yOrbC = useTransform(scrollY, [0, 1200], [0, -210]);
  const yOrbD = useTransform(scrollY, [0, 1200], [0, 190]);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 overflow-hidden pointer-events-none z-0 print-hidden"
    >
      {/* Obsidian Fluid base (dark) / Spatial Daylight Glass canvas (light) */}
      <div className="absolute inset-0 bg-gradient-to-br from-[#EFF4FB] via-[#E8F1FC] to-[#F4F8FF] dark:from-[#05070E] dark:via-[#070B16] dark:to-[#04060C] transition-colors duration-500" />

      {/* Organic Mesh Light Blobs with Dynamic Color + Subtle Scroll Parallax */}
      <motion.div
        style={{ y: prefersReducedMotion ? 0 : yOrbA, willChange: 'transform' }}
        className="absolute -top-36 -left-28"
      >
        <div
          className="aurora-orb-a w-[42rem] h-[42rem] rounded-full blur-[125px] transition-colors duration-1000 opacity-55 dark:opacity-100"
          style={{
            background: `radial-gradient(circle at center, ${palette.orbA}, transparent 70%)`,
          }}
        />
      </motion.div>

      <motion.div
        style={{ y: prefersReducedMotion ? 0 : yOrbB, willChange: 'transform' }}
        className="absolute top-[18%] -right-32"
      >
        <div
          className="aurora-orb-b w-[40rem] h-[40rem] rounded-full blur-[135px] transition-colors duration-1000 opacity-55 dark:opacity-100"
          style={{
            background: `radial-gradient(circle at center, ${palette.orbB}, transparent 70%)`,
          }}
        />
      </motion.div>

      <motion.div
        style={{ y: prefersReducedMotion ? 0 : yOrbC, willChange: 'transform' }}
        className="absolute -bottom-40 left-[22%]"
      >
        <div
          className="aurora-orb-c w-[38rem] h-[38rem] rounded-full blur-[140px] transition-colors duration-1000 opacity-45 dark:opacity-100"
          style={{
            background: `radial-gradient(circle at center, ${palette.orbC}, transparent 70%)`,
          }}
        />
      </motion.div>

      <motion.div
        style={{ y: prefersReducedMotion ? 0 : yOrbD, willChange: 'transform' }}
        className="absolute bottom-[8%] right-[16%]"
      >
        <div
          className="aurora-orb-a w-[28rem] h-[28rem] rounded-full blur-[120px] transition-colors duration-1000 opacity-45 dark:opacity-90"
          style={{
            background: `radial-gradient(circle at center, ${palette.orbD}, transparent 70%)`,
          }}
        />
      </motion.div>

      {/* Ultra-fine obsidian noise grain overlay for authentic glass refraction */}
      <div className="obsidian-noise-grain absolute inset-0 opacity-[0.025] dark:opacity-[0.042] mix-blend-overlay" />
    </div>
  );
}
