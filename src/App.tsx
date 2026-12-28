import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  motion,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useTransform,
} from 'motion/react';
import {
  Award,
  CheckCircle2,
  Flame,
  LogOut,
  Moon,
  Shield,
  ShieldCheck,
  Sparkles,
  Sun,
  UserCheck,
} from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { DynamicWallpaper, type WallpaperMood } from './components/DynamicWallpaper';
import { LiquidGlassSurface } from './components/LiquidGlassSurface';
import {
  ScrollReveal,
  ScrollStaggerGroup,
  ScrollStaggerItem,
} from './components/ScrollReveal';
import { FluidCloudCapsule } from './components/FluidCloudCapsule';
import { syncMyStudentSnapshot } from './lib/linkStorage';
import {
  createEmptyUserStats,
  reconcileUserStats,
  subscribeToUserStats,
  type UserStatsDoc,
} from './lib/statsStorage';

const StudyProofStudio = lazy(() =>
  import('./components/StudyProofStudio').then((m) => ({ default: m.StudyProofStudio }))
);
const TeenAchievementsPanel = lazy(() =>
  import('./components/TeenAchievementsPanel').then((m) => ({ default: m.TeenAchievementsPanel }))
);
const ParentInboxView = lazy(() =>
  import('./components/ParentInboxView').then((m) => ({ default: m.ParentInboxView }))
);
const DiscoverDeckView = lazy(() =>
  import('./components/DiscoverDeckView').then((m) => ({ default: m.DiscoverDeckView }))
);
const ConstellationView = lazy(() =>
  import('./components/ConstellationView').then((m) => ({ default: m.ConstellationView }))
);
const CirclesView = lazy(() =>
  import('./components/CirclesView').then((m) => ({ default: m.CirclesView }))
);
const AdminSafetyQueueView = lazy(() =>
  import('./components/AdminSafetyQueueView').then((m) => ({ default: m.AdminSafetyQueueView }))
);
const VerifyPassportPage = lazy(() =>
  import('./components/VerifyPassportPage').then((m) => ({ default: m.VerifyPassportPage }))
);
const ProgressStatsView = lazy(() =>
  import('./components/ProgressStatsView').then((m) => ({ default: m.ProgressStatsView }))
);
const OnboardingScreen = lazy(() =>
  import('./components/OnboardingScreen').then((m) => ({ default: m.OnboardingScreen }))
);
const LinkRequestsBell = lazy(() =>
  import('./components/LinkRequestsBell').then((m) => ({ default: m.LinkRequestsBell }))
);
const SchoolPortalView = lazy(() =>
  import('./components/SchoolPortalView').then((m) => ({ default: m.SchoolPortalView }))
);

function WorkspaceFallbackCard({ label = 'Loading ProofCraft module...' }: { label?: string }) {
  return (
    <div className="liquid-glass-card rounded-3xl p-8 text-center text-sm text-slate-600 dark:text-slate-300">
      {label}
    </div>
  );
}

type TeenTab =
  | 'discover'
  | 'studio'
  | 'progress'
  | 'constellation'
  | 'circles'
  | 'achievements';

interface PreviewStar {
  id: string;
  label: string;
  domain: string;
  x: number;
  y: number;
  mastery: string;
  status: 'fresh' | 'refresh';
  peers: string[];
}

const HERO_PREVIEW_STARS: PreviewStar[] = [
  {
    id: 'light',
    label: 'Light Reactions',
    domain: 'Biology',
    x: 88,
    y: 72,
    mastery: '96% · 90s Voice',
    status: 'fresh',
    peers: ['calvin', 'atp'],
  },
  {
    id: 'calvin',
    label: 'Calvin Cycle',
    domain: 'Biology',
    x: 204,
    y: 52,
    mastery: '92% · Grounded Quiz',
    status: 'fresh',
    peers: ['light', 'atp', 'carbon'],
  },
  {
    id: 'atp',
    label: 'ATP Synthase',
    domain: 'Biochemistry',
    x: 158,
    y: 138,
    mastery: '89% · Linked Node',
    status: 'fresh',
    peers: ['light', 'calvin', 'optics'],
  },
  {
    id: 'carbon',
    label: 'RuBisCO Fixation',
    domain: 'Biology',
    x: 288,
    y: 102,
    mastery: 'Needs 2m Refresh',
    status: 'refresh',
    peers: ['calvin'],
  },
  {
    id: 'optics',
    label: 'Photon Absorption',
    domain: 'Physics',
    x: 64,
    y: 154,
    mastery: '94% · Cross-Subject',
    status: 'fresh',
    peers: ['atp'],
  },
];

// Deterministic miniature 7x16 proof grid cluster for the hero showcase
const HERO_PROOF_TILES: Array<0 | 1 | 2 | 3 | 4 | 's'> = [
  1, 2, 0, 3, 2, 1, 0, 2, 3, 4, 2, 1, 3, 2, 4, 3,
  2, 3, 1, 2, 3, 0, 2, 3, 4, 3, 2, 's', 2, 3, 4, 4,
  0, 1, 2, 3, 4, 2, 1, 2, 3, 2, 1, 2, 3, 4, 3, 2,
  1, 2, 3, 1, 2, 3, 4, 2, 1, 2, 3, 4, 3, 2, 1, 3,
  2, 0, 1, 2, 3, 2, 1, 0, 2, 3, 4, 3, 2, 1, 2, 4,
];

function tileClassName(val: 0 | 1 | 2 | 3 | 4 | 's'): string {
  if (val === 's') {
    return 'bg-slate-300/60 dark:bg-slate-300/35 border-slate-300/80 dark:border-slate-200/50';
  }
  if (val === 4) {
    return 'bg-amber-400 border-amber-300/90 shadow-[0_0_10px_rgba(245,158,11,0.5)]';
  }
  if (val === 3) {
    return 'bg-cyan-400 border-cyan-300/85 shadow-[0_0_9px_rgba(6,182,212,0.45)]';
  }
  if (val === 2) {
    return 'bg-teal-400/75 border-teal-300/60';
  }
  if (val === 1) {
    return 'bg-teal-500/35 border-teal-400/40';
  }
  return 'bg-slate-200/70 dark:bg-white/[0.06] border-slate-300/50 dark:border-white/10';
}

function extractVerifyHash(pathname: string): string | null {
  const match = /^\/verify\/([a-zA-Z0-9_-]+)\/?$/.exec(pathname.trim());
  return match ? match[1] : null;
}

function HeroShowcaseStack() {
  const [activeStarId, setActiveStarId] = useState<string>('calvin');
  const activeStar =
    HERO_PREVIEW_STARS.find((s) => s.id === activeStarId) ?? HERO_PREVIEW_STARS[1];

  const starById = useMemo(
    () => new Map(HERO_PREVIEW_STARS.map((s) => [s.id, s])),
    []
  );

  const edges = useMemo(() => {
    const list: Array<[PreviewStar, PreviewStar]> = [];
    const seen = new Set<string>();
    for (const star of HERO_PREVIEW_STARS) {
      for (const peerId of star.peers) {
        const peer = starById.get(peerId);
        if (!peer) continue;
        const key = [star.id, peer.id].sort().join('-');
        if (seen.has(key)) continue;
        seen.add(key);
        list.push([star, peer]);
      }
    }
    return list;
  }, [starById]);

  return (
    <div className="lg:col-span-6 flex flex-col justify-center space-y-4">
      {/* Card 1: Interactive Mini Knowledge Constellation */}
      <ScrollReveal delay={0.05} yOffset={22}>
      <LiquidGlassSurface
        variant="card"
        hoverTiltMax={5}
        pressTiltMax={8}
        pressable
        className="p-5 sm:p-6"
        contentClassName="space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold text-[#0E6B76] dark:text-cyan-300">
              Interactive Knowledge Constellation
            </p>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">
              Verified Concept Graph
            </h2>
          </div>
          <span className="font-mono text-[11px] font-semibold text-[#0E6B76] dark:text-cyan-300 tabular-nums">
            sim &gt; 0.78
          </span>
        </div>

        <div className="rounded-[20px] bg-[#060914] border border-white/12 p-3 shadow-inner">
          <svg
            viewBox="0 0 360 185"
            role="img"
            aria-label="Interactive miniature knowledge constellation"
            className="w-full h-40 select-none"
          >
            <defs>
              <radialGradient id="heroStarGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.72" />
                <stop offset="65%" stopColor="#3B82F6" stopOpacity="0.16" />
                <stop offset="100%" stopColor="#0EA5E9" stopOpacity="0" />
              </radialGradient>
            </defs>

            <g opacity="0.18" stroke="#94A3B8" fill="none" strokeWidth="1">
              <circle cx="180" cy="96" r="52" strokeDasharray="3 4" />
              <circle cx="180" cy="96" r="94" strokeDasharray="3 5" />
            </g>

            {edges.map(([a, b]) => {
              const highlighted = a.id === activeStar.id || b.id === activeStar.id;
              return (
                <line
                  key={`${a.id}-${b.id}`}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={highlighted ? '#22D3EE' : '#334155'}
                  strokeWidth={highlighted ? 2.2 : 1.2}
                  strokeOpacity={highlighted ? 0.95 : 0.72}
                />
              );
            })}

            {HERO_PREVIEW_STARS.map((star) => {
              const isSelected = star.id === activeStar.id;
              const isFresh = star.status === 'fresh';
              return (
                <g
                  key={star.id}
                  transform={`translate(${star.x}, ${star.y})`}
                  onClick={() => setActiveStarId(star.id)}
                  onMouseEnter={() => setActiveStarId(star.id)}
                  className="cursor-pointer"
                >
                  {isFresh ? (
                    <circle
                      r={isSelected ? 22 : 16}
                      fill="url(#heroStarGlow)"
                      className="observatory-star-pulse"
                    />
                  ) : (
                    <circle
                      r={isSelected ? 16 : 12}
                      fill="none"
                      stroke="#F59E0B"
                      strokeOpacity="0.65"
                      strokeDasharray="3 3"
                      strokeWidth="1.2"
                    />
                  )}
                  {isSelected && (
                    <circle
                      r="10.5"
                      fill="none"
                      stroke="#F8FAFC"
                      strokeWidth="1.2"
                      strokeOpacity="0.88"
                    />
                  )}
                  <circle
                    r={isSelected ? 5.5 : 4.5}
                    fill={isFresh ? '#06B6D4' : '#94A3B8'}
                    stroke={isFresh ? '#E0F2FE' : '#F59E0B'}
                    strokeWidth="1.4"
                  />
                  <text
                    y="17"
                    textAnchor="middle"
                    fill={isFresh ? '#F1F5F9' : '#94A3B8'}
                    fontSize="9.5"
                    fontWeight={isSelected ? '600' : '500'}
                  >
                    {star.label}
                  </text>
                </g>
              );
            })}
          </svg>

          <div className="mt-1 px-3 py-2 rounded-2xl bg-white/[0.06] border border-white/10 flex items-center justify-between gap-2 text-[11px]">
            <span className="font-medium text-cyan-200 truncate">
              {activeStar.domain} · {activeStar.label}
            </span>
            <span
              className={`font-mono shrink-0 tabular-nums ${
                activeStar.status === 'refresh' ? 'text-amber-300' : 'text-emerald-300'
              }`}
            >
              {activeStar.mastery}
            </span>
          </div>
        </div>
      </LiquidGlassSurface>
      </ScrollReveal>

      {/* Bottom Stacked Row: Proof Grid Cluster + Iridescent Proof Artifact */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Card 2: 365-Day Proof Grid Tile Cluster */}
        <ScrollReveal delay={0.14} yOffset={22}>
        <LiquidGlassSurface
          variant="subcard"
          hoverTiltMax={6}
          pressTiltMax={10}
          pressable
          className="p-4 sm:p-5"
          contentClassName="space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
              <span>Proof Grid</span>
            </span>
            <span className="font-mono text-[11px] font-bold text-amber-600 dark:text-amber-300 tabular-nums">
              14d · 2 shields
            </span>
          </div>

          <div
            aria-label="Sample 365-day Proof Grid matrix"
            className="grid grid-cols-16 gap-1 py-1"
          >
            {HERO_PROOF_TILES.map((val, idx) => (
              <span
                key={idx}
                className={`aspect-square rounded-[3px] border ${tileClassName(val)}`}
              />
            ))}
          </div>

          <p className="text-[11px] text-slate-600 dark:text-slate-300">
            Server-verified quizzes, 90s oral defenses &amp; Co-Op sprints.
          </p>
        </LiquidGlassSurface>
        </ScrollReveal>

        {/* Card 3: Iridescent Verified Proof Artifact Badge */}
        <ScrollReveal delay={0.22} yOffset={22}>
        <LiquidGlassSurface
          variant="subcard"
          hoverTiltMax={6}
          pressTiltMax={10}
          pressable
          className="p-4 sm:p-5"
          contentClassName="flex items-center gap-3.5"
        >
          <div className="shimmer-crest-frame shrink-0">
            <div className="w-16 h-16 rounded-[16px] bg-[#060914] flex items-center justify-center overflow-hidden">
              <svg
                viewBox="0 0 120 120"
                role="img"
                aria-label="Iridescent ProofCraft verification crest"
                className="w-full h-full"
              >
                <defs>
                  <linearGradient id="crestGradHero" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#06B6D4" />
                    <stop offset="50%" stopColor="#3B82F6" />
                    <stop offset="100%" stopColor="#F59E0B" />
                  </linearGradient>
                </defs>
                <polygon
                  points="60,12 102,36 102,84 60,108 18,84 18,36"
                  fill="none"
                  stroke="url(#crestGradHero)"
                  strokeWidth="2.6"
                />
                <circle
                  cx="60"
                  cy="60"
                  r="24"
                  fill="none"
                  stroke="#38BDF8"
                  strokeOpacity="0.5"
                  strokeWidth="1.5"
                  strokeDasharray="3 3"
                />
                <circle cx="60" cy="36" r="4.5" fill="#06B6D4" />
                <circle cx="80" cy="70" r="4.5" fill="#F59E0B" />
                <circle cx="40" cy="70" r="4.5" fill="#10B981" />
                <line x1="60" y1="36" x2="80" y2="70" stroke="#94A3B8" strokeWidth="1.5" />
                <line x1="80" y1="70" x2="40" y2="70" stroke="#94A3B8" strokeWidth="1.5" />
                <line x1="40" y1="70" x2="60" y2="36" stroke="#94A3B8" strokeWidth="1.5" />
              </svg>
            </div>
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold">
              <span className="text-amber-600 dark:text-amber-300 inline-flex items-center gap-1">
                <Award className="w-3.5 h-3.5" />
                <span>Parent-Verified</span>
              </span>
              <span className="text-slate-400">·</span>
              <span className="font-mono text-[#0E6B76] dark:text-cyan-300 tabular-nums">96%</span>
            </div>
            <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
              Cellular Energy Proof
            </p>
            <p className="font-mono text-[10px] text-slate-500 dark:text-slate-400 truncate">
              SHA-256 · 8a4f9c2e17b0…
            </p>
          </div>
        </LiquidGlassSurface>
        </ScrollReveal>
      </div>
    </div>
  );
}

function WorkspaceShell() {
  const {
    user,
    profile,
    needsOnboarding,
    isLocalDemoEnabled,
    loading,
    authError,
    signInWithGoogle,
    signOut,
    switchDemoRole,
    getIdToken,
  } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const prefersReducedMotion = useReducedMotion();
  const [teenTab, setTeenTab] = useState<TeenTab>('studio');
  const [userStats, setUserStats] = useState<UserStatsDoc>(() => createEmptyUserStats('guest'));
  const reconciledUidRef = useRef<string | null>(null);
  const [verifyHash, setVerifyHash] = useState<string | null>(() =>
    extractVerifyHash(window.location.pathname)
  );
  const { scrollY } = useScroll();
  const [dockScrolled, setDockScrolled] = useState(false);
  useMotionValueEvent(scrollY, 'change', (latest) => {
    const next = latest > 36;
    if (next !== dockScrolled) {
      setDockScrolled(next);
    }
  });
  const heroTextParallaxY = useTransform(scrollY, [0, 700], [0, -22]);
  const heroStackParallaxY = useTransform(scrollY, [0, 700], [0, -44]);

  useEffect(() => {
    const onPopState = () => {
      setVerifyHash(extractVerifyHash(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const baseRole =
    profile?.role === 'parent'
      ? 'parent'
      : profile?.role === 'school'
      ? 'school'
      : 'teen';

  const activeRole = isLocalDemoEnabled
    ? profile?.active_demo_role ?? baseRole
    : baseRole;

  const showTeenTelemetry =
    profile?.role === 'student' || (isLocalDemoEnabled && activeRole === 'teen');

  useEffect(() => {
    if (!user || needsOnboarding || !profile?.onboarding_complete) {
      setUserStats(createEmptyUserStats('guest'));
      reconciledUidRef.current = null;
      return;
    }

    if (!showTeenTelemetry) {
      return;
    }

    const unsub = subscribeToUserStats(user.uid, (nextStats) => {
      setUserStats(nextStats);
      void syncMyStudentSnapshot({
        uid: user.uid,
        fullName: profile.full_name || profile.display_handle,
        idName: profile.id_name,
        ageBand: profile.age_band === '16-17' ? '16-17' : '14-15',
      });
    });

    if (reconciledUidRef.current !== user.uid) {
      reconciledUidRef.current = user.uid;
      void reconcileUserStats(getIdToken).then((reconciled) => {
        if (reconciled) {
          setUserStats(reconciled);
        }
      });
      void syncMyStudentSnapshot({
        uid: user.uid,
        fullName: profile.full_name || profile.display_handle,
        idName: profile.id_name,
        ageBand: profile.age_band === '16-17' ? '16-17' : '14-15',
      });
    }

    return () => unsub();
  }, [user, needsOnboarding, profile, showTeenTelemetry, getIdToken]);

  const navigateToVerifyHash = (hash: string) => {
    window.history.pushState({}, '', `/verify/${hash}`);
    setVerifyHash(hash);
  };

  const navigateHome = () => {
    window.history.pushState({}, '', '/');
    setVerifyHash(null);
  };

  const wallpaperMood: WallpaperMood = !user || needsOnboarding
    ? 'landing'
    : activeRole === 'parent'
    ? 'parent'
    : activeRole === 'school'
    ? 'school'
    : activeRole === 'admin'
    ? 'admin'
    : teenTab;

  if (verifyHash !== null) {
    return (
      <div className="relative min-h-screen">
        <DynamicWallpaper mood="constellation" />
        <div className="relative z-10">
          <Suspense fallback={<div className="max-w-3xl mx-auto px-6 py-16"><WorkspaceFallbackCard label="Loading verification registry..." /></div>}>
            <VerifyPassportPage hash={verifyHash} onBackHome={navigateHome} />
          </Suspense>
        </div>
      </div>
    );
  }

  const navItems: Array<{ id: TeenTab; label: string }> = [
    { id: 'discover', label: 'Discover' },
    { id: 'studio', label: 'Study Proof' },
    { id: 'progress', label: 'Progress' },
    { id: 'constellation', label: 'Constellation' },
    { id: 'circles', label: 'Circles' },
    { id: 'achievements', label: 'Badges' },
  ];

  return (
    <div className="relative min-h-screen text-[#0F172A] dark:text-[#F8FAFC] flex flex-col">
      <DynamicWallpaper mood={wallpaperMood} />

      {/* Android 17 Floating Centered Liquid Glass Dock (Scroll-Reactive) */}
      <div
        className={`sticky top-0 z-30 px-3 sm:px-6 transition-[padding] duration-300 print-hidden ${
          dockScrolled ? 'pt-2' : 'pt-3'
        }`}
      >
        <header className="max-w-6xl mx-auto flex justify-center">
          <motion.div
            animate={
              prefersReducedMotion
                ? undefined
                : {
                    scale: dockScrolled ? 0.985 : 1,
                    y: dockScrolled ? 2 : 0,
                  }
            }
            transition={{ type: 'spring', stiffness: 360, damping: 28, mass: 0.75 }}
            className={`w-full liquid-glass-dock liquid-specular-rim rounded-full flex items-center justify-between gap-2 transition-[height,padding,box-shadow,background-color,border-color] duration-300 ${
              dockScrolled
                ? 'liquid-glass-dock-scrolled px-3 sm:px-4 h-12 sm:h-[52px]'
                : 'px-3.5 sm:px-5 h-14 sm:h-15'
            }`}
          >
            {/* Brand Zone */}
            <div className="relative z-10 flex items-center gap-2.5 shrink-0 pl-1">
              <span className="w-7 h-7 rounded-full bg-gradient-to-br from-cyan-400 via-sky-500 to-emerald-500 flex items-center justify-center shadow-[0_4px_16px_rgba(6,182,212,0.45),inset_0_1.5px_1px_rgba(255,255,255,0.65)]">
                <Sparkles className="w-3.5 h-3.5 text-white" />
              </span>
              <span className="font-display text-base sm:text-lg font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
                ProofCraft
              </span>
            </div>

            {user && !needsOnboarding && profile ? (
              <>
                {/* Center Sliding Liquid Dock Navigation */}
                <nav
                  aria-label="Workspace navigation"
                  className="hidden lg:flex items-center gap-0.5 p-1 rounded-full bg-slate-900/[0.04] dark:bg-white/[0.05] border border-slate-200/70 dark:border-white/10"
                >
                  {activeRole === 'teen' ? (
                    navItems.map((item) => {
                      const active = teenTab === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setTeenTab(item.id)}
                          className={`relative px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                            active
                              ? 'text-[#0E6B76] dark:text-white'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="fluidDockActivePill"
                              transition={
                                prefersReducedMotion
                                  ? { duration: 0 }
                                  : { type: 'spring', stiffness: 420, damping: 24, mass: 0.7 }
                              }
                              className="absolute inset-0 rounded-full bg-white dark:bg-gradient-to-b dark:from-cyan-400/25 dark:to-blue-500/20 border border-slate-200/80 dark:border-cyan-300/40 shadow-[0_6px_16px_rgba(6,182,212,0.22),inset_0_1px_0_rgba(255,255,255,0.4)]"
                            />
                          )}
                          <span className="relative z-10">{item.label}</span>
                        </button>
                      );
                    })
                  ) : activeRole === 'parent' ? (
                    <span className="px-4 py-1 text-xs font-semibold text-amber-700 dark:text-amber-300 whitespace-nowrap">
                      Parent Trust Hub
                    </span>
                  ) : activeRole === 'school' ? (
                    <span className="px-4 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
                      School &amp; Educator Portal
                    </span>
                  ) : (
                    <span className="px-4 py-1 text-xs font-semibold text-indigo-700 dark:text-indigo-300 whitespace-nowrap">
                      Admin Safety Queue
                    </span>
                  )}
                </nav>

                {/* Right Fluid Cloud + Controls */}
                <div className="relative z-10 flex items-center gap-1.5 sm:gap-2 shrink-0">
                  {showTeenTelemetry && (
                    <>
                      <FluidCloudCapsule
                        stats={userStats}
                        onOpenProgress={() => {
                          if (activeRole !== 'teen' && isLocalDemoEnabled) {
                            void switchDemoRole('teen');
                          }
                          setTeenTab('progress');
                        }}
                        onOpenStudyProof={() => {
                          if (activeRole !== 'teen' && isLocalDemoEnabled) {
                            void switchDemoRole('teen');
                          }
                          setTeenTab('studio');
                        }}
                        onOpenCircles={() => {
                          if (activeRole !== 'teen' && isLocalDemoEnabled) {
                            void switchDemoRole('teen');
                          }
                          setTeenTab('circles');
                        }}
                      />
                      <Suspense fallback={null}>
                        <LinkRequestsBell />
                      </Suspense>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={toggleTheme}
                    aria-label={
                      theme === 'dark'
                        ? 'Switch to Light Glass mode'
                        : 'Switch to Obsidian Fluid dark mode'
                    }
                    title={theme === 'dark' ? 'Light Glass Mode' : 'Obsidian Fluid Dark Mode'}
                    className="relative z-10 p-2 sm:px-2.5 sm:py-1.5 glass-pill-secondary text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {theme === 'dark' ? (
                      <>
                        <Sun className="w-3.5 h-3.5 text-amber-400" />
                        <span className="hidden 2xl:inline">Light</span>
                      </>
                    ) : (
                      <>
                        <Moon className="w-3.5 h-3.5 text-cyan-600" />
                        <span className="hidden 2xl:inline">Obsidian</span>
                      </>
                    )}
                  </button>

                  {isLocalDemoEnabled && (
                    <div
                      role="group"
                      aria-label="Demo Role Preview"
                      title="Demo Role Preview (local testing only)"
                      className="hidden sm:flex items-center p-0.5 bg-slate-900/[0.04] dark:bg-white/[0.05] border border-slate-200/70 dark:border-white/10 rounded-full"
                    >
                      {(
                        [
                          { id: 'teen', label: 'Teen' },
                          { id: 'parent', label: 'Parent' },
                          { id: 'school', label: 'School' },
                          { id: 'admin', label: 'Safety' },
                        ] as const
                      ).map((r) => {
                        const selected = activeRole === r.id;
                        return (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => switchDemoRole(r.id)}
                            className={`relative px-2 py-1 text-[11px] font-semibold rounded-full whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                              selected
                                ? 'text-slate-900 dark:text-white'
                                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            {selected && (
                              <motion.span
                                layoutId="demoRolePill"
                                transition={
                                  prefersReducedMotion
                                    ? { duration: 0 }
                                    : { type: 'spring', stiffness: 440, damping: 25 }
                                }
                                className="absolute inset-0 rounded-full bg-white dark:bg-white/15 border border-slate-200/80 dark:border-white/25 shadow-sm"
                              />
                            )}
                            <span className="relative z-10">{r.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={signOut}
                    aria-label="Sign out"
                    className="p-2 sm:px-3 sm:py-1.5 glass-pill-secondary text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span className="hidden 2xl:inline">Sign Out</span>
                  </button>
                </div>
              </>
            ) : (
              <>
                <nav className="hidden md:flex items-center gap-6 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <span className="whitespace-nowrap shrink-0">Study Proof</span>
                  <span className="whitespace-nowrap shrink-0">Constellation</span>
                  <span className="whitespace-nowrap shrink-0">Parent &amp; School Trust</span>
                </nav>
                <div className="relative z-10 flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={toggleTheme}
                    aria-label={
                      theme === 'dark'
                        ? 'Switch to Light Glass mode'
                        : 'Switch to Obsidian Fluid dark mode'
                    }
                    className="relative z-10 px-3 py-1.5 glass-pill-secondary text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {theme === 'dark' ? (
                      <>
                        <Sun className="w-3.5 h-3.5 text-amber-400" />
                        <span className="hidden sm:inline">Light</span>
                      </>
                    ) : (
                      <>
                        <Moon className="w-3.5 h-3.5 text-cyan-600" />
                        <span className="hidden sm:inline">Obsidian</span>
                      </>
                    )}
                  </button>
                  {user ? (
                    <button
                      type="button"
                      onClick={signOut}
                      className="px-3.5 py-1.5 glass-pill-secondary text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  ) : (
                    <LiquidGlassSurface
                      as="button"
                      variant="primary"
                      magnetic
                      onClick={signInWithGoogle}
                      className="px-4 py-2 text-xs whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <span>Sign in with Google</span>
                    </LiquidGlassSurface>
                  )}
                </div>
              </>
            )}
          </motion.div>
        </header>
      </div>

      {/* Main Content */}
      <main className="relative z-10 flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10">
        {loading ? (
          <div className="py-24 text-center text-sm text-slate-500 dark:text-slate-400">
            Initializing Obsidian Fluid workspace...
          </div>
        ) : !user ? (
          /* Signed-Out Flagship Hero Split Layout */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center py-4 sm:py-8">
            <motion.div
              style={{ y: prefersReducedMotion ? 0 : heroTextParallaxY }}
              className="lg:col-span-6"
            >
              <ScrollStaggerGroup className="flex flex-col justify-center space-y-6">
                <ScrollStaggerItem className="space-y-4">
                  <p className="inline-flex items-center gap-2 text-xs font-semibold text-[#0E6B76] dark:text-cyan-300">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Privacy-first social learning · Ages 14–17</span>
                  </p>
                  <h1 className="text-4xl sm:text-5xl lg:text-[3.4rem] font-extrabold text-slate-900 dark:text-white leading-[1.06] tracking-[-0.035em]">
                    Prove mastery, not hours on a screen.
                  </h1>
                  <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
                    Turn study notes, photos, or PDFs into grounded quizzes and 90-second oral defenses, grow an interactive Knowledge Constellation, sprint inside Zero-DM Co-Op rooms, and share verified growth with parents and schools.
                  </p>
                </ScrollStaggerItem>

                <ScrollStaggerItem className="flex flex-wrap items-center gap-4 pt-1">
                  <LiquidGlassSurface
                    as="button"
                    variant="primary"
                    magnetic
                    onClick={signInWithGoogle}
                    className="px-7 py-3.5 text-sm cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Continue with Google to Enter ProofCraft</span>
                  </LiquidGlassSurface>
                </ScrollStaggerItem>

                {authError && (
                  <p className="text-sm text-rose-700 dark:text-rose-300 font-medium">{authError}</p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-2">
                  <ScrollStaggerItem>
                    <LiquidGlassSurface
                      variant="subcard"
                      hoverTiltMax={5}
                      pressable
                      className="p-4 h-full"
                    >
                      <p className="text-sm font-bold text-slate-900 dark:text-white">Zero open DMs</p>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                        Age-banded circles &amp; silent Co-Op sprints.
                      </p>
                    </LiquidGlassSurface>
                  </ScrollStaggerItem>
                  <ScrollStaggerItem>
                    <LiquidGlassSurface
                      variant="subcard"
                      hoverTiltMax={5}
                      pressable
                      className="p-4 h-full"
                    >
                      <p className="text-sm font-bold text-slate-900 dark:text-white">Minor privacy on</p>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                        EXIF stripping &amp; zero server AI retention.
                      </p>
                    </LiquidGlassSurface>
                  </ScrollStaggerItem>
                  <ScrollStaggerItem>
                    <LiquidGlassSurface
                      variant="subcard"
                      hoverTiltMax={5}
                      pressable
                      className="p-4 h-full"
                    >
                      <p className="text-sm font-bold text-slate-900 dark:text-white">OTP Trust Portals</p>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                        6-digit verified Parent &amp; School linking.
                      </p>
                    </LiquidGlassSurface>
                  </ScrollStaggerItem>
                </div>
              </ScrollStaggerGroup>
            </motion.div>

            <motion.div
              style={{ y: prefersReducedMotion ? 0 : heroStackParallaxY }}
              className="lg:col-span-6"
            >
              <HeroShowcaseStack />
            </motion.div>
          </div>
        ) : needsOnboarding || !profile?.onboarding_complete ? (
          <Suspense fallback={<WorkspaceFallbackCard label="Loading onboarding..." />}>
            <OnboardingScreen />
          </Suspense>
        ) : (
          /* Signed-In Workspace */
          <div className="space-y-6">
            {/* Mobile/Tablet Floating Liquid Glass Tab Dock */}
            {activeRole === 'teen' && (
              <div className="lg:hidden overflow-x-auto no-scrollbar pb-1 print-hidden">
                <div className="inline-flex items-center gap-1 p-1 rounded-full liquid-glass-dock">
                  {navItems.map((item) => {
                    const active = teenTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setTeenTab(item.id)}
                        className={`relative px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                          active
                            ? 'text-[#0E6B76] dark:text-white'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="mobileFluidDockPill"
                            transition={
                              prefersReducedMotion
                                ? { duration: 0 }
                                : { type: 'spring', stiffness: 420, damping: 24, mass: 0.7 }
                            }
                            className="absolute inset-0 rounded-full bg-white dark:bg-cyan-500/25 border border-slate-200/80 dark:border-cyan-300/40 shadow-sm"
                          />
                        )}
                        <span className="relative z-10">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Active Role Context Line */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400 print-hidden">
              <div className="flex flex-wrap items-center gap-2">
                <UserCheck className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                <span>
                  Signed in as{' '}
                  <strong className="text-slate-900 dark:text-white">
                    {profile.full_name || profile.display_handle}
                  </strong>{' '}
                  <span className="font-mono text-[#0E6B76] dark:text-cyan-300">
                    (@{profile.id_name})
                  </span>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Workspace:{' '}
                  <strong
                    className={
                      activeRole === 'parent'
                        ? 'text-amber-700 dark:text-amber-300'
                        : activeRole === 'school'
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : activeRole === 'admin'
                        ? 'text-indigo-700 dark:text-indigo-300'
                        : 'text-[#0E6B76] dark:text-cyan-300'
                    }
                  >
                    {activeRole === 'parent'
                      ? 'Parent / Guardian'
                      : activeRole === 'school'
                      ? `School / Educator${profile.institution_name ? ` (${profile.institution_name})` : ''}`
                      : activeRole === 'admin'
                      ? 'Admin Safety Moderator'
                      : 'Student Workspace'}
                  </strong>
                </span>
              </div>
              {isLocalDemoEnabled && (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-400 dark:text-slate-500">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Demo Role Preview active (local dev)</span>
                </span>
              )}
            </div>

            <Suspense fallback={<WorkspaceFallbackCard />}>
              {activeRole === 'teen' ? (
                teenTab === 'discover' ? (
                  <DiscoverDeckView />
                ) : teenTab === 'studio' ? (
                  <StudyProofStudio
                    onOpenConstellation={() => setTeenTab('constellation')}
                  />
                ) : teenTab === 'progress' ? (
                  <ProgressStatsView
                    stats={userStats}
                    onGoToStudyProof={() => setTeenTab('studio')}
                    onGoToCircles={() => setTeenTab('circles')}
                  />
                ) : teenTab === 'constellation' ? (
                  <ConstellationView
                    onGoToStudyProof={() => setTeenTab('studio')}
                    onOpenVerifyHash={navigateToVerifyHash}
                  />
                ) : teenTab === 'circles' ? (
                  <CirclesView />
                ) : (
                  <TeenAchievementsPanel />
                )
              ) : activeRole === 'parent' ? (
                <ParentInboxView />
              ) : activeRole === 'school' ? (
                <SchoolPortalView />
              ) : (
                <AdminSafetyQueueView />
              )}
            </Suspense>
          </div>
        )}
      </main>

      <footer className="relative z-10 mt-8 px-4 sm:px-6 pb-6 print-hidden">
        <div className="max-w-6xl mx-auto liquid-glass-sub rounded-full px-5 py-3 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-600 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5 text-cyan-500" />
            <span>ProofCraft · Privacy-First Study Proof &amp; Parent/School Trust</span>
          </span>
          <span>No open chat · No public leaderboards · Minor privacy enforced</span>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <WorkspaceShell />
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
