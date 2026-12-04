import { useEffect, useRef, useState } from 'react';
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
import { StudyProofStudio } from './components/StudyProofStudio';
import { TeenAchievementsPanel } from './components/TeenAchievementsPanel';
import { ParentInboxView } from './components/ParentInboxView';
import { DiscoverDeckView } from './components/DiscoverDeckView';
import { ConstellationView } from './components/ConstellationView';
import { CirclesView } from './components/CirclesView';
import { AdminSafetyQueueView } from './components/AdminSafetyQueueView';
import { VerifyPassportPage } from './components/VerifyPassportPage';
import { ProgressStatsView } from './components/ProgressStatsView';
import { OnboardingScreen } from './components/OnboardingScreen';
import { LinkRequestsBell } from './components/LinkRequestsBell';
import { SchoolPortalView } from './components/SchoolPortalView';
import { syncMyStudentSnapshot } from './lib/linkStorage';
import {
  createEmptyUserStats,
  reconcileUserStats,
  subscribeToUserStats,
  type UserStatsDoc,
} from './lib/statsStorage';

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
    x: 92,
    y: 78,
    mastery: '96% · 90s Oral Defense',
    status: 'fresh',
    peers: ['calvin', 'atp'],
  },
  {
    id: 'calvin',
    label: 'Calvin Cycle',
    domain: 'Biology',
    x: 204,
    y: 58,
    mastery: '92% · Grounded Quiz',
    status: 'fresh',
    peers: ['light', 'atp', 'carbon'],
  },
  {
    id: 'atp',
    label: 'ATP Synthase',
    domain: 'Biochemistry',
    x: 158,
    y: 146,
    mastery: '89% · Connected Node',
    status: 'fresh',
    peers: ['light', 'calvin', 'optics'],
  },
  {
    id: 'carbon',
    label: 'RuBisCO Fixation',
    domain: 'Biology',
    x: 288,
    y: 108,
    mastery: 'Needs 2-Min Refresh',
    status: 'refresh',
    peers: ['calvin'],
  },
  {
    id: 'optics',
    label: 'Photon Absorption',
    domain: 'Physics',
    x: 68,
    y: 162,
    mastery: '94% · Cross-Subject Link',
    status: 'fresh',
    peers: ['atp'],
  },
];

function extractVerifyHash(pathname: string): string | null {
  const match = /^\/verify\/([a-zA-Z0-9_-]+)\/?$/.exec(pathname.trim());
  return match ? match[1] : null;
}

function AmbientAuroraLayer() {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 overflow-hidden pointer-events-none z-0 print-hidden"
    >
      {/* Base Observatory gradient */}
      <div className="absolute inset-0 bg-gradient-to-b from-[#F4F7FB] via-[#EDF4FB] to-[#F8FAFC] dark:from-[#060913] dark:via-[#080E1E] dark:to-[#0B1120] transition-colors duration-300" />

      {/* Top-left Deep Teal / Cyan Aurora Orb */}
      <div className="aurora-orb-a absolute -top-28 -left-24 w-[36rem] h-[36rem] rounded-full bg-[#0EA5E9]/14 dark:bg-[#0E6B76]/35 blur-[120px]" />

      {/* Right-center Electric Cyan Aurora Orb */}
      <div className="aurora-orb-b absolute top-1/4 -right-28 w-[34rem] h-[34rem] rounded-full bg-[#38BDF8]/16 dark:bg-[#0EA5E9]/22 blur-[130px]" />

      {/* Bottom Soft Violet / Amber Aurora Orb */}
      <div className="aurora-orb-c absolute -bottom-32 left-1/3 w-[32rem] h-[32rem] rounded-full bg-amber-400/12 dark:bg-violet-600/18 blur-[135px]" />

      {/* Subtle Ambient Warm Amber Accent Orb */}
      <div className="aurora-orb-a absolute bottom-12 right-1/4 w-[22rem] h-[22rem] rounded-full bg-teal-400/10 dark:bg-amber-500/10 blur-[120px]" />
    </div>
  );
}

function HeroObservatoryPreview() {
  const [activeStarId, setActiveStarId] = useState<string>('calvin');
  const activeStar =
    HERO_PREVIEW_STARS.find((s) => s.id === activeStarId) ?? HERO_PREVIEW_STARS[1];

  const starById = new Map(HERO_PREVIEW_STARS.map((s) => [s.id, s]));
  const edges: Array<[PreviewStar, PreviewStar]> = [];
  const seen = new Set<string>();
  for (const star of HERO_PREVIEW_STARS) {
    for (const peerId of star.peers) {
      const peer = starById.get(peerId);
      if (!peer) continue;
      const key = [star.id, peer.id].sort().join('-');
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push([star, peer]);
    }
  }

  return (
    <div className="lg:col-span-5 glass-panel rounded-3xl p-6 sm:p-7 flex flex-col justify-between space-y-5 relative overflow-hidden">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#0E6B76] dark:text-sky-400">
            Interactive Preview · Observatory
          </p>
          <h2 className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
            Constellation &amp; Proof Artifact
          </h2>
        </div>
        <span className="px-2.5 py-1 rounded-full text-[11px] font-mono font-semibold bg-sky-500/12 text-[#0E6B76] dark:text-sky-300 border border-sky-500/25">
          sim &gt; 0.78
        </span>
      </div>

      {/* Live Miniature Constellation Canvas */}
      <div className="rounded-2xl bg-[#070C1A] border border-slate-800/80 dark:border-white/15 p-3 shadow-inner">
        <svg
          viewBox="0 0 360 205"
          role="img"
          aria-label="Interactive miniature constellation preview"
          className="w-full h-44 select-none"
        >
          <defs>
            <radialGradient id="heroStarGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.65" />
              <stop offset="65%" stopColor="#0EA5E9" stopOpacity="0.14" />
              <stop offset="100%" stopColor="#0EA5E9" stopOpacity="0" />
            </radialGradient>
          </defs>

          <g opacity="0.16" stroke="#94A3B8" fill="none" strokeWidth="1">
            <circle cx="180" cy="104" r="56" strokeDasharray="3 4" />
            <circle cx="180" cy="104" r="98" strokeDasharray="3 5" />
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
                stroke={highlighted ? '#38BDF8' : '#334155'}
                strokeWidth={highlighted ? 2 : 1.2}
                strokeOpacity={highlighted ? 0.95 : 0.7}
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
                    strokeOpacity="0.6"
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
                    strokeOpacity="0.85"
                  />
                )}
                <circle
                  r={isSelected ? 5.5 : 4.5}
                  fill={isFresh ? '#0EA5E9' : '#94A3B8'}
                  stroke={isFresh ? '#E0F2FE' : '#F59E0B'}
                  strokeWidth="1.4"
                />
                <text
                  y="17"
                  textAnchor="middle"
                  fill={isFresh ? '#E2E8F0' : '#94A3B8'}
                  fontSize="9.5"
                  fontWeight={isSelected ? '600' : '500'}
                >
                  {star.label}
                </text>
              </g>
            );
          })}
        </svg>

        <div className="mt-1 px-2.5 py-2 rounded-xl bg-white/[0.05] border border-white/10 flex items-center justify-between gap-2 text-[11px]">
          <span className="font-medium text-sky-200 truncate">
            {activeStar.domain} · {activeStar.label}
          </span>
          <span
            className={`font-mono shrink-0 ${
              activeStar.status === 'refresh' ? 'text-amber-300' : 'text-emerald-300'
            }`}
          >
            {activeStar.mastery}
          </span>
        </div>
      </div>

      {/* Collectible Bespoke SVG Crest Preview */}
      <div className="glass-subcard rounded-2xl p-4 flex items-center gap-4">
        <div className="shimmer-crest-frame shrink-0">
          <div className="w-16 h-16 rounded-[14px] bg-[#070C1A] flex items-center justify-center overflow-hidden">
            <svg
              viewBox="0 0 120 120"
              role="img"
              aria-label="Sample bespoke ProofCraft geometric crest"
              className="w-full h-full"
            >
              <defs>
                <linearGradient id="crestGradHero" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#38BDF8" />
                  <stop offset="55%" stopColor="#0E6B76" />
                  <stop offset="100%" stopColor="#F59E0B" />
                </linearGradient>
              </defs>
              <polygon
                points="60,12 102,36 102,84 60,108 18,84 18,36"
                fill="none"
                stroke="url(#crestGradHero)"
                strokeWidth="2.5"
              />
              <circle cx="60" cy="60" r="24" fill="none" stroke="#38BDF8" strokeOpacity="0.45" strokeWidth="1.5" strokeDasharray="3 3" />
              <circle cx="60" cy="36" r="4.2" fill="#38BDF8" />
              <circle cx="80" cy="70" r="4.2" fill="#F59E0B" />
              <circle cx="40" cy="70" r="4.2" fill="#10B981" />
              <line x1="60" y1="36" x2="80" y2="70" stroke="#94A3B8" strokeWidth="1.5" />
              <line x1="80" y1="70" x2="40" y2="70" stroke="#94A3B8" strokeWidth="1.5" />
              <line x1="40" y1="70" x2="60" y2="36" stroke="#94A3B8" strokeWidth="1.5" />
            </svg>
          </div>
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2 text-[11px] font-semibold">
            <span className="text-amber-600 dark:text-amber-400 inline-flex items-center gap-1">
              <Award className="w-3.5 h-3.5" />
              <span>Parent-Verified</span>
            </span>
            <span className="text-slate-400">·</span>
            <span className="text-[#0E6B76] dark:text-sky-300 font-mono">96%</span>
          </div>
          <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
            Photosynthesis &amp; Cellular Energy
          </p>
          <p className="font-mono text-[10px] text-slate-500 dark:text-slate-400 truncate">
            SHA-256 · 8a4f9c2e17b043d1…
          </p>
        </div>
      </div>

      <div className="pt-1 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
        <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
        <span>Protected by sub-second Safety Shield · Minor privacy enforced</span>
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
  const [teenTab, setTeenTab] = useState<TeenTab>('studio');
  const [userStats, setUserStats] = useState<UserStatsDoc>(() => createEmptyUserStats('guest'));
  const reconciledUidRef = useRef<string | null>(null);
  const [verifyHash, setVerifyHash] = useState<string | null>(() =>
    extractVerifyHash(window.location.pathname)
  );

  useEffect(() => {
    const onPopState = () => {
      setVerifyHash(extractVerifyHash(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (!user || needsOnboarding || !profile?.onboarding_complete) {
      setUserStats(createEmptyUserStats('guest'));
      reconciledUidRef.current = null;
      return;
    }

    if (profile.role !== 'student') {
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
      void reconcileUserStats(getIdToken);
      void syncMyStudentSnapshot({
        uid: user.uid,
        fullName: profile.full_name || profile.display_handle,
        idName: profile.id_name,
        ageBand: profile.age_band === '16-17' ? '16-17' : '14-15',
      });
    }

    return () => unsub();
  }, [user, needsOnboarding, profile, getIdToken]);

  const navigateToVerifyHash = (hash: string) => {
    window.history.pushState({}, '', `/verify/${hash}`);
    setVerifyHash(hash);
  };

  const navigateHome = () => {
    window.history.pushState({}, '', '/');
    setVerifyHash(null);
  };

  if (verifyHash !== null) {
    return (
      <div className="relative min-h-screen">
        <AmbientAuroraLayer />
        <div className="relative z-10">
          <VerifyPassportPage hash={verifyHash} onBackHome={navigateHome} />
        </div>
      </div>
    );
  }

  const baseRole =
    profile?.role === 'parent'
      ? 'parent'
      : profile?.role === 'school'
      ? 'school'
      : 'teen';

  const activeRole = isLocalDemoEnabled
    ? profile?.active_demo_role ?? baseRole
    : baseRole;

  return (
    <div className="relative min-h-screen text-[#0F172A] dark:text-slate-100 flex flex-col">
      <AmbientAuroraLayer />

      {/* Floating Frosted Liquid Glass Header */}
      <div className="sticky top-0 z-30 px-4 sm:px-6 pt-3 print-hidden">
        <header className="max-w-6xl mx-auto glass-panel rounded-2xl px-4 sm:px-5 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 shrink-0">
            <span className="w-7 h-7 rounded-xl bg-gradient-to-br from-[#0EA5E9] to-[#0E6B76] flex items-center justify-center shadow-[0_4px_14px_rgba(14,165,233,0.35),inset_0_1px_0_rgba(255,255,255,0.45)]">
              <Sparkles className="w-3.5 h-3.5 text-white" />
            </span>
            <span className="font-display text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
              ProofCraft
            </span>
          </div>

          {user && !needsOnboarding && profile ? (
            <>
              {/* Zone 2: Clean single-line navigation links */}
              <nav className="hidden lg:flex items-center gap-0.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                {activeRole === 'teen' ? (
                  <>
                    {(
                      [
                        { id: 'discover', label: 'Discover' },
                        { id: 'studio', label: 'Study Proof' },
                        { id: 'progress', label: 'Progress' },
                        { id: 'constellation', label: 'Constellation' },
                        { id: 'circles', label: 'Circles' },
                        { id: 'achievements', label: 'Badges' },
                      ] as Array<{ id: TeenTab; label: string }>
                    ).map((item) => {
                      const active = teenTab === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setTeenTab(item.id)}
                          className={`px-2.5 py-1.5 rounded-full whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                            active
                              ? 'bg-sky-500/15 dark:bg-sky-400/15 text-[#0E6B76] dark:text-sky-300 border border-sky-500/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                              : 'hover:text-slate-900 dark:hover:text-white hover:bg-slate-900/5 dark:hover:bg-white/[0.06] border border-transparent'
                          }`}
                        >
                          {item.label}
                        </button>
                      );
                    })}
                  </>
                ) : activeRole === 'parent' ? (
                  <span className="px-3.5 py-1.5 rounded-full bg-amber-500/12 text-amber-700 dark:text-amber-300 border border-amber-500/25 font-semibold whitespace-nowrap shrink-0">
                    Parent Trust Hub
                  </span>
                ) : activeRole === 'school' ? (
                  <span className="px-3.5 py-1.5 rounded-full bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 font-semibold whitespace-nowrap shrink-0">
                    School &amp; Educator Portal
                  </span>
                ) : (
                  <span className="px-3.5 py-1.5 rounded-full bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border border-indigo-500/25 font-semibold whitespace-nowrap shrink-0">
                    Admin Safety Queue
                  </span>
                )}
              </nav>

              {/* Zone 3: Proof Streak Pill + Link Requests Bell + Theme Toggle + Local Demo Switcher + Sign Out */}
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                {profile.role === 'student' && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        if (activeRole !== 'teen' && isLocalDemoEnabled) {
                          void switchDemoRole('teen');
                        }
                        setTeenTab('progress');
                      }}
                      title="Open My Stats & Proof Streak"
                      className={`px-2.5 py-1.5 rounded-full border text-xs font-mono font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                        userStats.current_proof_streak > 0
                          ? 'bg-amber-500/15 dark:bg-amber-400/15 border-amber-400/45 text-amber-700 dark:text-amber-300 shadow-[0_0_18px_rgba(245,158,11,0.25),inset_0_1px_0_rgba(255,255,255,0.28)] hover:brightness-110'
                          : 'glass-subcard text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/[0.1]'
                      }`}
                    >
                      <Flame
                        className={`w-3.5 h-3.5 ${
                          userStats.current_proof_streak > 0
                            ? 'text-amber-500 dark:text-amber-400'
                            : 'text-slate-400'
                        }`}
                      />
                      <span className="tabular-nums">{userStats.current_proof_streak}d</span>
                      {userStats.rest_shields_available > 0 && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] text-[#0E6B76] dark:text-sky-300 pl-1 border-l border-slate-300/60 dark:border-white/15">
                          <Shield className="w-3 h-3" />
                          <span>{userStats.rest_shields_available}</span>
                        </span>
                      )}
                    </button>

                    <LinkRequestsBell />
                  </>
                )}

                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label={
                    theme === 'dark'
                      ? 'Switch to Spatial Daylight light mode'
                      : 'Switch to Midnight Observatory dark mode'
                  }
                  title={
                    theme === 'dark' ? 'Switch to Spatial Daylight' : 'Switch to Midnight Observatory'
                  }
                  className="px-2.5 py-1.5 rounded-full glass-subcard text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/[0.1] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  {theme === 'dark' ? (
                    <>
                      <Sun className="w-3.5 h-3.5 text-amber-400" />
                      <span className="hidden xl:inline">Daylight</span>
                    </>
                  ) : (
                    <>
                      <Moon className="w-3.5 h-3.5 text-sky-600" />
                      <span className="hidden xl:inline">Midnight</span>
                    </>
                  )}
                </button>

                {isLocalDemoEnabled && (
                  <div
                    role="group"
                    aria-label="Demo Role Preview"
                    title="Demo Role Preview (local testing only)"
                    className="hidden sm:flex items-center p-1 glass-subcard rounded-full"
                  >
                    <button
                      type="button"
                      onClick={() => switchDemoRole('teen')}
                      className={`px-2 py-1 text-[11px] font-semibold rounded-full transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                        activeRole === 'teen'
                          ? 'bg-white dark:bg-sky-500/20 text-[#0E6B76] dark:text-sky-200 shadow-sm border border-slate-200/80 dark:border-sky-400/35'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white border border-transparent'
                      }`}
                    >
                      Teen
                    </button>
                    <button
                      type="button"
                      onClick={() => switchDemoRole('parent')}
                      className={`px-2 py-1 text-[11px] font-semibold rounded-full transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                        activeRole === 'parent'
                          ? 'bg-white dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 shadow-sm border border-slate-200/80 dark:border-amber-400/35'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white border border-transparent'
                      }`}
                    >
                      Parent
                    </button>
                    <button
                      type="button"
                      onClick={() => switchDemoRole('school')}
                      className={`px-2 py-1 text-[11px] font-semibold rounded-full transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                        activeRole === 'school'
                          ? 'bg-white dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 shadow-sm border border-slate-200/80 dark:border-emerald-400/35'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white border border-transparent'
                      }`}
                    >
                      School
                    </button>
                    <button
                      type="button"
                      onClick={() => switchDemoRole('admin')}
                      className={`px-2 py-1 text-[11px] font-semibold rounded-full transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                        activeRole === 'admin'
                          ? 'bg-white dark:bg-indigo-500/25 text-indigo-700 dark:text-indigo-200 shadow-sm border border-slate-200/80 dark:border-indigo-400/35'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white border border-transparent'
                      }`}
                    >
                      Safety
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={signOut}
                  className="px-2.5 py-1.5 glass-pill-secondary text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden xl:inline">Sign Out</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
                <span className="whitespace-nowrap shrink-0">Study Proof</span>
                <span className="whitespace-nowrap shrink-0">Circles &amp; Co-Op</span>
                <span className="whitespace-nowrap shrink-0">Parent &amp; School Trust</span>
              </nav>
              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label={
                    theme === 'dark'
                      ? 'Switch to Spatial Daylight light mode'
                      : 'Switch to Midnight Observatory dark mode'
                  }
                  className="px-3 py-1.5 rounded-full glass-subcard text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/[0.1] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  {theme === 'dark' ? (
                    <>
                      <Sun className="w-3.5 h-3.5 text-amber-400" />
                      <span className="hidden sm:inline">Daylight</span>
                    </>
                  ) : (
                    <>
                      <Moon className="w-3.5 h-3.5 text-sky-600" />
                      <span className="hidden sm:inline">Midnight</span>
                    </>
                  )}
                </button>
                {user ? (
                  <button
                    type="button"
                    onClick={signOut}
                    className="px-3 py-1.5 glass-pill-secondary text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={signInWithGoogle}
                    className="px-4 py-2 glass-pill-primary text-xs whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Sign in with Google
                  </button>
                )}
              </div>
            </>
          )}
        </header>
      </div>

      {/* Main Content */}
      <main className="relative z-10 flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10">
        {loading ? (
          <div className="py-24 text-center text-sm text-slate-500 dark:text-slate-400">
            Loading your Midnight Observatory workspace...
          </div>
        ) : !user ? (
          /* Signed-Out Welcome Split Layout */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch py-4 sm:py-6">
            <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
              <div className="space-y-4">
                <p className="inline-flex items-center gap-2 text-xs font-semibold text-[#0E6B76] dark:text-sky-400">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Privacy-first social learning · Ages 14–17</span>
                </p>
                <h1 className="text-4xl sm:text-5xl font-extrabold text-slate-900 dark:text-white leading-[1.12]">
                  Prove what you understand, not hours on a screen.
                </h1>
                <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
                  Turn study notes, textbook photos, or PDFs into grounded quizzes and 90-second oral defenses, grow your Knowledge Constellation, sprint inside Zero-DM Co-Op rooms, and export a verifiable Growth Passport.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-1">
                <button
                  type="button"
                  onClick={signInWithGoogle}
                  className="px-7 py-3.5 glass-pill-primary text-sm cursor-pointer inline-flex items-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Continue with Google to Enter ProofCraft</span>
                </button>
              </div>

              {authError && (
                <p className="text-sm text-rose-700 dark:text-rose-300 font-medium">{authError}</p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4">
                <div className="glass-subcard rounded-2xl p-4">
                  <p className="text-sm font-bold text-slate-900 dark:text-white">Zero open DMs</p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                    Age-banded circles &amp; silent Co-Op Focus Rooms.
                  </p>
                </div>
                <div className="glass-subcard rounded-2xl p-4">
                  <p className="text-sm font-bold text-slate-900 dark:text-white">Minor privacy on</p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                    EXIF/GPS stripping + zero server AI log retention.
                  </p>
                </div>
                <div className="glass-subcard rounded-2xl p-4">
                  <p className="text-sm font-bold text-slate-900 dark:text-white">Verifiable Passport</p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                    OTP-linked Parent &amp; School trust portals.
                  </p>
                </div>
              </div>
            </div>

            <HeroObservatoryPreview />
          </div>
        ) : needsOnboarding || !profile?.onboarding_complete ? (
          <OnboardingScreen />
        ) : (
          /* Signed-In Workspace */
          <div className="space-y-6">
            {/* Tablet/Mobile Sub-Navigation when in Teen View */}
            {activeRole === 'teen' && (
              <div className="flex lg:hidden flex-wrap items-center gap-2 pb-1 print-hidden">
                {(
                  [
                    { id: 'discover', label: 'Discover' },
                    { id: 'studio', label: 'Study Proof' },
                    { id: 'progress', label: 'Progress' },
                    { id: 'constellation', label: 'Constellation' },
                    { id: 'circles', label: 'Circles' },
                    { id: 'achievements', label: 'Badges' },
                  ] as Array<{ id: TeenTab; label: string }>
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTeenTab(item.id)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer transition-all ${
                      teenTab === item.id
                        ? 'glass-pill-primary'
                        : 'glass-subcard text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}

            {/* Active Role Context Line */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400 print-hidden">
              <div className="flex flex-wrap items-center gap-2">
                <UserCheck className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                <span>
                  Signed in as{' '}
                  <strong className="text-slate-900 dark:text-white">
                    {profile.full_name || profile.display_handle}
                  </strong>{' '}
                  <span className="font-mono text-[#0E6B76] dark:text-sky-300">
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
                        : 'text-[#0E6B76] dark:text-sky-400'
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
                <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500">
                  Demo Role Preview active (local dev)
                </span>
              )}
            </div>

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
          </div>
        )}
      </main>

      <footer className="relative z-10 mt-8 px-4 sm:px-6 pb-6 print-hidden">
        <div className="max-w-6xl mx-auto glass-panel rounded-2xl px-5 py-4 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-600 dark:text-slate-400">
          <span>ProofCraft · Privacy-First Study Proof &amp; Parent/School Trust</span>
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
