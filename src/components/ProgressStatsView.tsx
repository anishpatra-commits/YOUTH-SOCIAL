import { useMemo } from 'react';
import {
  Award,
  Flame,
  RefreshCw,
  Shield,
  ShieldCheck,
  Sparkles,
  Target,
  Users,
} from 'lucide-react';
import type { UserStatsDoc } from '../lib/statsStorage';
import { ProofHeatmap } from './ProofHeatmap';
import { LiquidGlassSurface } from './LiquidGlassSurface';
import { ScrollProgressBar, ScrollReveal } from './ScrollReveal';

interface ProgressStatsViewProps {
  stats: UserStatsDoc;
  onGoToStudyProof: () => void;
  onGoToCircles: () => void;
}

const SKILL_PILLARS: Array<{
  key: keyof UserStatsDoc['category_counts'];
  label: string;
  description: string;
  color: string;
  barClass: string;
}> = [
  {
    key: 'Learning',
    label: 'Learning',
    description: 'Verified Study Proof quizzes & oral defenses',
    color: '#0EA5E9',
    barClass: 'bg-[#0EA5E9]',
  },
  {
    key: 'Creation',
    label: 'Creation',
    description: 'Parent-verified milestones & circle builds',
    color: '#F59E0B',
    barClass: 'bg-amber-500',
  },
  {
    key: 'Practice',
    label: 'Practice',
    description: '25-min Co-Op focus sprints & oral drills',
    color: '#14B8A6',
    barClass: 'bg-teal-500',
  },
  {
    key: 'Resilience',
    label: 'Resilience',
    description: 'Recovered “Needs one more pass” concepts',
    color: '#10B981',
    barClass: 'bg-emerald-500',
  },
  {
    key: 'Exploration',
    label: 'Exploration',
    description: 'Forked project paths & offline roadmaps',
    color: '#8B5CF6',
    barClass: 'bg-violet-500',
  },
];

export function ProgressStatsView({
  stats,
  onGoToStudyProof,
  onGoToCircles,
}: ProgressStatsViewProps) {
  const todayKey = new Date().toISOString().slice(0, 10);
  const todayEntry = stats.daily_activity[todayKey];
  const activeToday = Boolean(todayEntry && todayEntry.status === 'active' && todayEntry.actions_count > 0);
  const daysUntilNextShield =
    stats.rest_shields_available >= 2
      ? 0
      : 5 - (stats.consecutive_active_days % 5 || 0);

  const skillMetrics = useMemo(() => {
    const total = SKILL_PILLARS.reduce(
      (sum, p) => sum + (stats.category_counts[p.key] ?? 0),
      0
    );
    const maxVal = Math.max(
      1,
      ...SKILL_PILLARS.map((p) => stats.category_counts[p.key] ?? 0)
    );

    const radius = 52;
    const circumference = 2 * Math.PI * radius;
    let offsetAcc = 0;

    const segments = SKILL_PILLARS.map((p) => {
      const count = stats.category_counts[p.key] ?? 0;
      const pct = total > 0 ? count / total : 0;
      const dashLen = pct * circumference;
      const seg = {
        ...p,
        count,
        pct: Math.round(pct * 100),
        barPct: Math.round((count / maxVal) * 100),
        dashArray: `${dashLen} ${circumference}`,
        dashOffset: -offsetAcc,
      };
      offsetAcc += dashLen;
      return seg;
    });

    return { total, radius, circumference, segments };
  }, [stats.category_counts]);

  return (
    <div className="space-y-8">
      <ScrollProgressBar />
      {/* Header & Verification Integrity Banner */}
      <ScrollReveal yOffset={18}>
      <LiquidGlassSurface
        as="section"
        variant="card"
        hoverTiltMax={2}
        className="p-6 sm:p-7"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#0E6B76] dark:text-cyan-300">
              <ShieldCheck className="w-4 h-4" />
              <span>Server-Verified Growth Telemetry · Zero Self-Reported Streaks</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              My Stats &amp; Proof Streak
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Opening the app never extends your streak. Only server-verified proofs—passing a Study Proof quiz, completing a 90s Live Oral Defense, finishing a 25-minute Co-Op Focus Sprint, or receiving a Parent-Verified milestone—count toward your commitment grid.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-3 shrink-0">
            {/* Rest Shields Bank */}
            <LiquidGlassSurface variant="subcard" hoverTiltMax={4} className="px-4 py-3">
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1.5">
                  {[0, 1].map((slot) => {
                    const earned = slot < stats.rest_shields_available;
                    return (
                      <span
                        key={slot}
                        className={`w-7 h-7 rounded-xl flex items-center justify-center border transition-colors ${
                          earned
                            ? 'bg-cyan-500/20 border-cyan-400/50 text-[#0E6B76] dark:text-cyan-300 shadow-[0_0_14px_rgba(6,182,212,0.32)]'
                            : 'bg-slate-200/50 dark:bg-white/[0.04] border-slate-300/60 dark:border-white/10 text-slate-400 dark:text-slate-600'
                        }`}
                        title={earned ? 'Rest Shield Ready' : 'Empty Shield Slot'}
                      >
                        <Shield className="w-3.5 h-3.5" />
                      </span>
                    );
                  })}
                </div>
                <div className="text-xs">
                  <p className="font-bold text-slate-900 dark:text-white font-mono tabular-nums">
                    {stats.rest_shields_available} / 2 Rest Shields
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {stats.rest_shields_available >= 2
                      ? 'Shield bank full'
                      : `${daysUntilNextShield} active day${daysUntilNextShield === 1 ? '' : 's'} to next shield`}
                  </p>
                </div>
              </div>
            </LiquidGlassSurface>

            {!activeToday ? (
              <div className="flex flex-wrap items-center gap-2">
                <LiquidGlassSurface
                  as="button"
                  variant="primary"
                  magnetic
                  onClick={onGoToStudyProof}
                  className="px-4 py-2 text-xs cursor-pointer"
                >
                  Verify Today via Study Proof
                </LiquidGlassSurface>
                <LiquidGlassSurface
                  as="button"
                  variant="secondary"
                  magnetic
                  onClick={onGoToCircles}
                  className="px-4 py-2 text-xs cursor-pointer"
                >
                  Join 25m Co-Op Sprint
                </LiquidGlassSurface>
              </div>
            ) : (
              <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  Today locked in ({todayEntry?.actions_count ?? 1} verified proof
                  {(todayEntry?.actions_count ?? 1) === 1 ? '' : 's'})
                </span>
              </p>
            )}
          </div>
        </div>
      </LiquidGlassSurface>
      </ScrollReveal>

      {/* 4 Builder Telemetry KPI Cards */}
      <section
        aria-label="Builder Telemetry Key Metrics"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
      >
        {/* KPI 1: Active Proof Streak */}
        <ScrollReveal delay={0}>
        <LiquidGlassSurface
          as="article"
          variant="card"
          pressable
          hoverTiltMax={5}
          pressTiltMax={9}
          className="p-5 h-full"
        >
          <div className="flex flex-col justify-between space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="font-semibold">Active Proof Streak</span>
              <Flame
                className={`w-4 h-4 ${
                  stats.current_proof_streak > 0
                    ? 'text-amber-500 dark:text-amber-400'
                    : 'text-slate-400'
                }`}
              />
            </div>
            <div>
              <p className="font-mono text-3xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                {stats.current_proof_streak}d
              </p>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                Best streak: {stats.best_proof_streak}d · {stats.rest_shields_available} shield
                {stats.rest_shields_available === 1 ? '' : 's'}
              </p>
            </div>
          </div>
        </LiquidGlassSurface>
        </ScrollReveal>

        {/* KPI 2: Total Days Committed */}
        <ScrollReveal delay={0.05}>
        <LiquidGlassSurface
          as="article"
          variant="card"
          pressable
          hoverTiltMax={5}
          pressTiltMax={9}
          className="p-5 h-full"
        >
          <div className="flex flex-col justify-between space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="font-semibold">Total Days Committed</span>
              <Target className="w-4 h-4 text-[#0E6B76] dark:text-cyan-400" />
            </div>
            <div>
              <p className="font-mono text-3xl font-extrabold text-[#0E6B76] dark:text-cyan-300 tabular-nums">
                {stats.total_days_committed}d
              </p>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                Lifetime verified days · Never resets
              </p>
            </div>
          </div>
        </LiquidGlassSurface>
        </ScrollReveal>

        {/* KPI 3: Bounce-Back Resilience */}
        <ScrollReveal delay={0.1}>
        <LiquidGlassSurface
          as="article"
          variant="card"
          pressable
          hoverTiltMax={5}
          pressTiltMax={9}
          className="p-5 h-full"
        >
          <div className="flex flex-col justify-between space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="font-semibold">Bounce-Back Resilience</span>
              <RefreshCw className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div>
              <p className="font-mono text-3xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {stats.bounce_back_recoveries}
              </p>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                Weak concepts mastered after retry
              </p>
            </div>
          </div>
        </LiquidGlassSurface>
        </ScrollReveal>

        {/* KPI 4: Verified Craft & Ripples */}
        <ScrollReveal delay={0.15}>
        <LiquidGlassSurface
          as="article"
          variant="card"
          pressable
          hoverTiltMax={5}
          pressTiltMax={9}
          className="p-5 h-full"
        >
          <div className="flex flex-col justify-between space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="font-semibold">Concepts &amp; Peer Ripples</span>
              <Award className="w-4 h-4 text-amber-500 dark:text-amber-400" />
            </div>
            <div>
              <p className="font-mono text-3xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                {stats.concepts_mastered_count}
              </p>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                {stats.coop_sprints_completed} sprints · {stats.projects_shipped} shipped ·{' '}
                {stats.total_ripples} ripples
              </p>
            </div>
          </div>
        </LiquidGlassSurface>
        </ScrollReveal>
      </section>

      {/* 365-Day Proof Grid Heatmap */}
      <ScrollReveal>
      <LiquidGlassSurface as="section" variant="card" hoverTiltMax={1.5} className="p-6 sm:p-8">
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 dark:border-white/10 pb-4">
            <div>
              <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                365-Day Proof Grid
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                Hover or focus any day cell to inspect verified study proofs, oral defenses, Co-Op sprints, and Rest-Shielded days.
              </p>
            </div>
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
              UTC Verified Calendar
            </span>
          </div>

          <ProofHeatmap dailyActivity={stats.daily_activity} />
        </div>
      </LiquidGlassSurface>
      </ScrollReveal>

      {/* Skill Balance Breakdown + Co-Op / Recovery Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <ScrollReveal className="lg:col-span-7">
        <LiquidGlassSurface
          as="section"
          variant="card"
          hoverTiltMax={2}
          className="p-6 sm:p-8"
        >
          <div className="space-y-6">
          <div className="border-b border-slate-200/70 dark:border-white/10 pb-4">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              Skill Balance Breakdown
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              Distribution of verified effort across Learning, Creation, Practice, Resilience, and Exploration.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-6 items-center">
            {/* Segmented SVG Donut Ring */}
            <div className="sm:col-span-5 flex items-center justify-center">
              <div className="relative w-40 h-40">
                <svg
                  viewBox="0 0 140 140"
                  role="img"
                  aria-label="Skill balance proportional ring chart"
                  className="w-full h-full -rotate-90"
                >
                  <circle
                    cx="70"
                    cy="70"
                    r={skillMetrics.radius}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="14"
                    className="text-slate-200/70 dark:text-white/[0.08]"
                  />
                  {skillMetrics.total > 0 &&
                    skillMetrics.segments.map((seg) =>
                      seg.count > 0 ? (
                        <circle
                          key={seg.key}
                          cx="70"
                          cy="70"
                          r={skillMetrics.radius}
                          fill="none"
                          stroke={seg.color}
                          strokeWidth="14"
                          strokeDasharray={seg.dashArray}
                          strokeDashoffset={seg.dashOffset}
                          strokeLinecap="butt"
                        />
                      ) : null
                    )}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="font-mono text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">
                    {skillMetrics.total}
                  </span>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Verified Points
                  </span>
                </div>
              </div>
            </div>

            {/* Category Proportional Bars */}
            <div className="sm:col-span-7 space-y-3.5">
              {skillMetrics.segments.map((seg) => (
                <div key={seg.key} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: seg.color }}
                      />
                      <span>{seg.label}</span>
                    </span>
                    <span className="font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                      {seg.count} ({seg.pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-200/80 dark:bg-white/10 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${seg.barClass}`}
                      style={{ width: `${seg.count > 0 ? Math.max(6, seg.barPct) : 0}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {seg.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
          </div>
        </LiquidGlassSurface>
        </ScrollReveal>

        {/* How Proof Streak & Rest Shields Work */}
        <ScrollReveal delay={0.08} className="lg:col-span-5">
        <LiquidGlassSurface
          as="section"
          variant="card"
          hoverTiltMax={2}
          className="p-6 sm:p-8"
        >
          <div className="space-y-5">
            <div className="border-b border-slate-200/70 dark:border-white/10 pb-4">
              <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                Streak &amp; Rest Shield Rules
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                Built for deep offline growth—never anxiety or fake screen-time check-ins.
              </p>
            </div>

            <ul className="space-y-3 text-xs text-slate-600 dark:text-slate-300">
              <li className="liquid-glass-sub rounded-[20px] p-3.5 flex items-start gap-3">
                <Sparkles className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">
                    4 Server-Verified Triggers
                  </p>
                  <p className="mt-0.5">
                    Pass a Study Proof quiz, complete a 90s Live Oral Defense, finish a 25-min Co-Op Sprint, or earn a Parent-Verified milestone.
                  </p>
                </div>
              </li>
              <li className="liquid-glass-sub rounded-[20px] p-3.5 flex items-start gap-3">
                <Shield className="w-4 h-4 text-cyan-300 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">
                    Automatic Rest Shields (Max 2)
                  </p>
                  <p className="mt-0.5">
                    Earn +1 Rest Shield every 5 consecutive active days. Miss a busy exam or family day? 1 shield automatically protects your streak and marks the day silver on your Proof Grid.
                  </p>
                </div>
              </li>
              <li className="liquid-glass-sub rounded-[20px] p-3.5 flex items-start gap-3">
                <Users className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">
                    Zero Public Leaderboards
                  </p>
                  <p className="mt-0.5">
                    Your Proof Streak is private to you and your Parent Trust Hub—Circles only celebrate collective team momentum.
                  </p>
                </div>
              </li>
            </ul>
          </div>
        </LiquidGlassSurface>
        </ScrollReveal>
      </div>
    </div>
  );
}
