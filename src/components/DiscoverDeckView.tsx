import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Compass,
  GitFork,
  HeartHandshake,
  Lightbulb,
  Loader2,
  Sparkles,
  Timer,
  X,
} from 'lucide-react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { POSSIBILITY_DECK_CARDS } from '../data/possibilityDeck';
import {
  getTodayDateKey,
  markDiscoveryViewed,
  recordDiscoverReaction,
  saveForkedGoal,
  seedDiscoverProjectsIfNeeded,
  toggleGoalMilestone,
  type DiscoverProjectDoc,
  type GoalDoc,
  type GoalMilestone,
  type StructuredReactionType,
} from '../lib/sprint2Storage';
import { syncPortfolioStats } from '../lib/statsStorage';
import { OfflineFocusTimer } from './OfflineFocusTimer';
import { LiquidGlassSurface } from './LiquidGlassSurface';
import { ScrollProgressBar, ScrollReveal } from './ScrollReveal';

type AgeFilter = 'all' | '14-15' | '16-17';
type DifficultyFilter = 'all' | 'beginner' | 'intermediate' | 'advanced';

function difficultyBadgeStyle(diff: 'beginner' | 'intermediate' | 'advanced'): string {
  if (diff === 'beginner') {
    return 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30';
  }
  if (diff === 'intermediate') {
    return 'bg-sky-500/12 text-[#0E6B76] dark:text-sky-300 border border-sky-500/30';
  }
  return 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border border-amber-500/30';
}

export function DiscoverDeckView() {
  const { user, getIdToken } = useAuth();
  const [projects, setProjects] = useState<DiscoverProjectDoc[]>([]);
  const [viewedIds, setViewedIds] = useState<string[]>([]);
  const [reactedKeys, setReactedKeys] = useState<Set<string>>(new Set());
  const [goals, setGoals] = useState<GoalDoc[]>([]);
  const [loading, setLoading] = useState(true);

  const [ageFilter, setAgeFilter] = useState<AgeFilter>('all');
  const [diffFilter, setDiffFilter] = useState<DifficultyFilter>('all');

  // Fork Path Modal State
  const [forkTarget, setForkTarget] = useState<DiscoverProjectDoc | null>(null);
  const [forkSkill, setForkSkill] = useState<'beginner' | 'intermediate' | 'advanced'>('beginner');
  const [forkTools, setForkTools] = useState('');
  const [forking, setForking] = useState(false);
  const [forkError, setForkError] = useState<string | null>(null);
  const [rippleNotice, setRippleNotice] = useState<string | null>(null);

  // Offline Focus Timer State
  const [offlineSession, setOfflineSession] = useState<{
    title: string;
    minutes: number;
    steps: string[];
  } | null>(null);

  useEffect(() => {
    if (!user) return;
    let active = true;

    let seeded = false;
    let latestDocs: DiscoverProjectDoc[] = [];

    void seedDiscoverProjectsIfNeeded().finally(() => {
      if (!active) return;
      seeded = true;
      if (latestDocs.length > 0 || seeded) {
        setLoading(false);
      }
    });

    const projectsQuery = query(
      collection(db, 'discover_projects'),
      where('visibility', '==', 'catalog')
    );

    const unsubProjects = onSnapshot(
      projectsQuery,
      (snap) => {
        if (!active) return;
        const docs = snap.docs
          .map((d) => d.data() as DiscoverProjectDoc)
          .sort((a, b) => a.project_id.localeCompare(b.project_id));
        latestDocs = docs;
        setProjects(docs);
        if (docs.length > 0 || seeded) {
          setLoading(false);
        }
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'discover_projects')
    );

    const dateKey = getTodayDateKey();
    const progressQuery = query(
      collection(db, 'discover_progress'),
      where('owner_id', '==', user.uid)
    );
    const unsubProgress = onSnapshot(
      progressQuery,
      (snap) => {
        if (!active) return;
        const todayDoc = snap.docs.find((d) => d.data()?.date_key === dateKey);
        if (todayDoc) {
          const data = todayDoc.data() as { viewed_project_ids?: string[] };
          setViewedIds(Array.isArray(data.viewed_project_ids) ? data.viewed_project_ids : []);
        } else {
          setViewedIds([]);
        }
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'discover_progress')
    );

    const reactionsQuery = query(
      collection(db, 'discover_reactions'),
      where('owner_id', '==', user.uid)
    );
    const unsubReactions = onSnapshot(
      reactionsQuery,
      (snap) => {
        if (!active) return;
        const keys = new Set<string>();
        snap.docs.forEach((d) => {
          const data = d.data() as { project_id: string; reaction_type: string };
          keys.add(`${data.project_id}:${data.reaction_type}`);
        });
        setReactedKeys(keys);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'discover_reactions')
    );

    const goalsQuery = query(
      collection(db, 'goals'),
      where('owner_id', '==', user.uid)
    );
    const unsubGoals = onSnapshot(
      goalsQuery,
      (snap) => {
        if (!active) return;
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<GoalDoc, 'id'>) }))
          .sort((a, b) => (b.created_at?.toMillis() ?? 0) - (a.created_at?.toMillis() ?? 0));
        setGoals(list);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'goals')
    );

    return () => {
      active = false;
      unsubProjects();
      unsubProgress();
      unsubReactions();
      unsubGoals();
    };
  }, [user]);

  const filteredProjects = projects.slice(0, 12).filter((p) => {
    const matchesAge = ageFilter === 'all' || p.age_band === ageFilter;
    const matchesDiff = diffFilter === 'all' || p.difficulty === diffFilter;
    return matchesAge && matchesDiff;
  });

  const viewedCount = Math.min(12, viewedIds.length);
  const ringCircumference = 2 * Math.PI * 22;
  const ringOffset = ringCircumference * (1 - viewedCount / 12);

  const handleMarkViewed = async (projectId: string) => {
    if (!user) return;
    const next = await markDiscoveryViewed({
      uid: user.uid,
      projectId,
      currentViewedIds: viewedIds,
    });
    setViewedIds(next);
  };

  const handleReaction = async (
    project: DiscoverProjectDoc,
    reactionType: Exclude<StructuredReactionType, 'forked'>
  ) => {
    if (!user) return;
    await handleMarkViewed(project.project_id);
    await recordDiscoverReaction({
      uid: user.uid,
      project,
      reactionType,
      incrementRipple: false,
    });
  };

  const openForkModal = (project: DiscoverProjectDoc) => {
    setForkTarget(project);
    setForkSkill(project.difficulty);
    const cardMeta = POSSIBILITY_DECK_CARDS.find((c) => c.project_id === project.project_id);
    setForkTools(cardMeta?.tools_hint || '');
    setForkError(null);
    void handleMarkViewed(project.project_id);
  };

  const handleConfirmFork = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !forkTarget) return;
    setForkError(null);
    setForking(true);

    try {
      const token = await getIdToken();
      const cardMeta = POSSIBILITY_DECK_CARDS.find((c) => c.project_id === forkTarget.project_id);
      const resp = await fetch('/api/discover/fork', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          project_title: forkTarget.title,
          category: forkTarget.category,
          summary: forkTarget.summary,
          base_steps: cardMeta?.base_steps ?? [forkTarget.summary],
          skill_level: forkSkill,
          tools_budget: forkTools.trim(),
        }),
      });

      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Could not fork this project path.');
      }

      const forked = data as {
        adapted_title: string;
        coaching_note: string;
        milestones: GoalMilestone[];
      };

      const goalId = `goal_${forkTarget.project_id}_${Date.now()}`;
      await saveForkedGoal({
        goalId,
        uid: user.uid,
        title: forked.adapted_title,
        category: forkTarget.category,
        forked_from_project_id: forkTarget.project_id,
        forked_from_title: forkTarget.title,
        difficulty: forkSkill,
        tools_budget: forkTools.trim(),
        coaching_note: forked.coaching_note,
        milestones: forked.milestones,
      });
      void syncPortfolioStats(getIdToken);

      await recordDiscoverReaction({
        uid: user.uid,
        project: forkTarget,
        reactionType: 'forked',
        incrementRipple: true,
      });

      setRippleNotice(
        `Forked "${forked.adapted_title}" into your Goals · Private ripple sent to @${forkTarget.creator_handle}`
      );
      setForkTarget(null);
    } catch (err) {
      setForkError(err instanceof Error ? err.message : 'Unable to fork project path.');
    } finally {
      setForking(false);
    }
  };

  return (
    <div className="space-y-8">
      <ScrollProgressBar />
      {/* Top Bounded Discovery Bar with Glowing Circular Daily Counter */}
      <ScrollReveal yOffset={18}>
      <LiquidGlassSurface as="section" variant="card" hoverTiltMax={2} className="p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <div className="relative w-14 h-14 shrink-0 flex items-center justify-center rounded-full bg-cyan-500/12 shadow-[0_0_24px_rgba(6,182,212,0.28)]">
              <svg className="w-14 h-14 -rotate-90" viewBox="0 0 52 52" aria-hidden="true">
                <defs>
                  <linearGradient id="dailyRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#22D3EE" />
                    <stop offset="100%" stopColor="#3B82F6" />
                  </linearGradient>
                </defs>
                <circle
                  cx="26"
                  cy="26"
                  r="22"
                  fill="none"
                  stroke="currentColor"
                  className="text-slate-200 dark:text-white/10"
                  strokeWidth="4"
                />
                <circle
                  cx="26"
                  cy="26"
                  r="22"
                  fill="none"
                  stroke="url(#dailyRingGrad)"
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                  className="transition-all duration-300"
                />
              </svg>
              <span className="absolute font-mono text-xs font-bold text-slate-900 dark:text-white tabular-nums">
                {viewedCount}/12
              </span>
            </div>
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                Bounded Possibility Deck
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5 tabular-nums">
                {viewedCount === 12
                  ? '12 / 12 explored today — ready to build offline?'
                  : `${viewedCount} / 12 explored today · Finite daily deck`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <LiquidGlassSurface
              as="button"
              variant="secondary"
              magnetic
              onClick={() => {
                const firstActiveGoal = goals.find((g) => g.status === 'active');
                setOfflineSession({
                  title: firstActiveGoal?.title || '25-Minute Offline Build Sprint',
                  minutes: 25,
                  steps:
                    firstActiveGoal?.milestones.map((m) => m.title) ?? [
                      'Set aside your phone or close extra tabs.',
                      'Work on one real-world experiment, build, or study chapter.',
                      'Return to ProofCraft to prove what you learned.',
                    ],
                });
              }}
              className="px-4 py-2.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Timer className="w-4 h-4 text-[#0E6B76] dark:text-cyan-400" />
              <span>Take It Offline</span>
            </LiquidGlassSurface>
          </div>
        </div>
      </LiquidGlassSurface>
      </ScrollReveal>

      {rippleNotice && (
        <div className="p-4 rounded-2xl bg-sky-500/12 border border-sky-500/30 backdrop-blur-xl flex items-center justify-between gap-4 text-sm text-slate-900 dark:text-sky-100">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-[#0E6B76] dark:text-sky-400 shrink-0" />
            <span>{rippleNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setRippleNotice(null)}
            aria-label="Dismiss notification"
            className="text-xs font-semibold text-[#0E6B76] dark:text-sky-300 hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Age Band & Difficulty Filters */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 max-w-full">
          <div className="flex items-center gap-1 p-1 glass-subcard rounded-full max-w-full overflow-x-auto no-scrollbar">
            {(['all', '14-15', '16-17'] as AgeFilter[]).map((band) => (
              <button
                key={band}
                type="button"
                onClick={() => setAgeFilter(band)}
                className={`px-3 sm:px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  ageFilter === band
                    ? 'bg-white dark:bg-sky-500/20 text-slate-900 dark:text-sky-200 shadow-sm border border-slate-200/80 dark:border-sky-400/35'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white border border-transparent'
                }`}
              >
                {band === 'all' ? 'All Ages (14–17)' : `Ages ${band}`}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 glass-subcard rounded-full max-w-full overflow-x-auto no-scrollbar">
            {(['all', 'beginner', 'intermediate', 'advanced'] as DifficultyFilter[]).map((diff) => (
              <button
                key={diff}
                type="button"
                onClick={() => setDiffFilter(diff)}
                className={`px-2.5 sm:px-3.5 py-1.5 rounded-full text-xs font-semibold capitalize transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  diffFilter === diff
                    ? 'bg-white dark:bg-sky-500/20 text-slate-900 dark:text-sky-200 shadow-sm border border-slate-200/80 dark:border-sky-400/35'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white border border-transparent'
                }`}
              >
                {diff === 'all' ? 'All Levels' : diff}
              </button>
            ))}
          </div>
        </div>

        <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          Showing {filteredProjects.length} of 12 daily paths
        </span>
      </div>

      {/* Possibility Deck Grid */}
      {loading ? (
        <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
          Loading today’s 12 curated discoveries...
        </div>
      ) : filteredProjects.length === 0 ? (
        <div className="glass-panel rounded-3xl p-10 text-center space-y-2">
          <Compass className="w-8 h-8 text-slate-400 dark:text-slate-500 mx-auto" />
          <p className="text-sm font-semibold text-slate-900 dark:text-white">
            No discoveries match that filter
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Try switching age band or difficulty level above.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {filteredProjects.map((project, idx) => {
            const isViewed = viewedIds.includes(project.project_id);
            const cardMeta = POSSIBILITY_DECK_CARDS.find(
              (c) => c.project_id === project.project_id
            );

            return (
              <ScrollReveal
                key={project.project_id}
                delay={(idx % 2) * 0.06}
                className="h-full"
              >
              <LiquidGlassSurface
                as="article"
                variant="card"
                pressable
                hoverTiltMax={4.5}
                pressTiltMax={8}
                onMouseEnter={() => {
                  if (!isViewed && viewedIds.length < 12) {
                    void handleMarkViewed(project.project_id);
                  }
                }}
                className="p-6 h-full"
                contentClassName="flex flex-col justify-between"
              >
                <div className="flex flex-col justify-between h-full space-y-5">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[#0E6B76] dark:text-sky-400">{project.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>Ages {project.age_band}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold capitalize ${difficultyBadgeStyle(
                          project.difficulty
                        )}`}
                      >
                        {project.difficulty}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums">{project.offline_minutes}m offline</span>
                    </div>
                    {isViewed && (
                      <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                        Viewed
                      </span>
                    )}
                  </div>

                  <div>
                    <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                      {project.title}
                    </h2>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Shared by @{project.creator_handle}
                    </p>
                  </div>

                  <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                    {project.summary}
                  </p>
                </div>

                {/* Structured Action-First Reactions Only */}
                <div className="pt-4 border-t border-slate-200/70 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleReaction(project, 'learned')}
                      className={`px-2.5 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition-all whitespace-nowrap cursor-pointer ${
                        reactedKeys.has(`${project.project_id}:learned`)
                          ? 'border-sky-400/50 bg-sky-500/15 text-[#0E6B76] dark:text-sky-300'
                          : 'border-slate-200/80 dark:border-white/12 bg-white/70 dark:bg-white/[0.04] text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-white/[0.09]'
                      }`}
                    >
                      <Lightbulb className="w-3.5 h-3.5" />
                      <span>I learned something</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleReaction(project, 'can_help')}
                      className={`px-2.5 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition-all whitespace-nowrap cursor-pointer ${
                        reactedKeys.has(`${project.project_id}:can_help`)
                          ? 'border-sky-400/50 bg-sky-500/15 text-[#0E6B76] dark:text-sky-300'
                          : 'border-slate-200/80 dark:border-white/12 bg-white/70 dark:bg-white/[0.04] text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-white/[0.09]'
                      }`}
                    >
                      <HeartHandshake className="w-3.5 h-3.5" />
                      <span>I can help</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleReaction(project, 'inspired')}
                      className={`px-2.5 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition-all whitespace-nowrap cursor-pointer ${
                        reactedKeys.has(`${project.project_id}:inspired`)
                          ? 'border-amber-400/50 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                          : 'border-slate-200/80 dark:border-white/12 bg-white/70 dark:bg-white/[0.04] text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-white/[0.09]'
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>You inspired me</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <LiquidGlassSurface
                      as="button"
                      variant="secondary"
                      magnetic
                      onClick={() =>
                        setOfflineSession({
                          title: project.title,
                          minutes: project.offline_minutes,
                          steps: cardMeta?.base_steps ?? [],
                        })
                      }
                      title="Start offline sprint for this project"
                      className="px-3 py-1.5 text-xs whitespace-nowrap cursor-pointer"
                    >
                      <Timer className="w-3.5 h-3.5" />
                      <span>Offline</span>
                    </LiquidGlassSurface>
                    <LiquidGlassSurface
                      as="button"
                      variant="primary"
                      magnetic
                      onClick={() => openForkModal(project)}
                      className="px-4 py-1.5 text-xs whitespace-nowrap cursor-pointer"
                    >
                      <GitFork className="w-3.5 h-3.5" />
                      <span>Fork Path</span>
                    </LiquidGlassSurface>
                  </div>
                </div>
                </div>
              </LiquidGlassSurface>
              </ScrollReveal>
            );
          })}
        </div>
      )}

      {/* My Forked Goals & Milestones */}
      <ScrollReveal>
      <LiquidGlassSurface as="section" variant="card" hoverTiltMax={2} className="p-6 sm:p-8">
        <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200/70 dark:border-white/10">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              My Forked Project Paths
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
              Paths adapted to your skill level and available tools. Check off milestones as you build offline.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
            {goals.length} active path{goals.length === 1 ? '' : 's'}
          </span>
        </div>

        {goals.length === 0 ? (
          <p className="py-6 text-sm text-slate-500 dark:text-slate-400">
            Click “Fork Path” on any card above to tailor its steps to your tools and budget.
          </p>
        ) : (
          <div className="space-y-6">
            {goals.map((goal) => {
              const doneCount = goal.milestones.filter((m) => m.completed).length;
              return (
                <div
                  key={goal.id}
                  className="p-5 rounded-2xl glass-subcard space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-[#0E6B76] dark:text-sky-400">{goal.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize">{goal.difficulty}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {doneCount}/{goal.milestones.length} steps complete
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white mt-1">
                        {goal.title}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                        {goal.coaching_note}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setOfflineSession({
                          title: goal.title,
                          minutes: 25,
                          steps: goal.milestones.filter((m) => !m.completed).map((m) => m.title),
                        })
                      }
                      className="px-4 py-2 glass-pill-secondary text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Timer className="w-3.5 h-3.5 text-[#0E6B76] dark:text-sky-400" />
                      <span>Take It Offline</span>
                    </button>
                  </div>

                  <div className="space-y-2">
                    {goal.milestones.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => toggleGoalMilestone({ goal, milestoneId: m.id })}
                        className={`w-full text-left p-3.5 rounded-xl border transition-all flex items-start gap-3 cursor-pointer ${
                          m.completed
                            ? 'border-emerald-500/35 bg-emerald-500/12'
                            : 'border-slate-200/80 dark:border-white/12 bg-white/75 dark:bg-white/[0.04] hover:bg-white dark:hover:bg-white/[0.08]'
                        }`}
                      >
                        <CheckCircle2
                          className={`w-4 h-4 shrink-0 mt-0.5 ${
                            m.completed ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-300 dark:text-slate-600'
                          }`}
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`text-sm font-medium ${
                                m.completed ? 'line-through text-slate-500 dark:text-slate-400' : 'text-slate-900 dark:text-white'
                              }`}
                            >
                              {m.title}
                            </span>
                            <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                              ~{m.estimated_minutes}m
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                            {m.guidance}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        </div>
      </LiquidGlassSurface>
      </ScrollReveal>

      {/* Fork Path Modal */}
      {forkTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Fork Project Path"
          className="fixed inset-0 z-50 bg-[#04060D]/80 backdrop-blur-xl flex items-center justify-center p-4"
        >
          <LiquidGlassSurface
            variant="modal"
            hoverTiltMax={1.5}
            className="max-w-lg w-full p-6 sm:p-8 text-slate-900 dark:text-slate-100"
          >
            <div className="space-y-5">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200/70 dark:border-white/10">
              <div>
                <p className="text-xs font-semibold text-[#0E6B76] dark:text-sky-400">
                  Fork Path · Tailored for you
                </p>
                <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
                  {forkTarget.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setForkTarget(null)}
                aria-label="Close modal"
                className="p-2 rounded-full glass-subcard text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmFork} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
                  Your skill level for this project
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['beginner', 'intermediate', 'advanced'] as const).map((level) => (
                    <button
                      key={level}
                      type="button"
                      onClick={() => setForkSkill(level)}
                      className={`py-2 px-3 rounded-xl border text-xs font-semibold capitalize transition-all cursor-pointer ${
                        forkSkill === level
                          ? 'border-[#0EA5E9] bg-sky-500/15 text-[#0E6B76] dark:text-sky-200'
                          : 'border-slate-200/80 dark:border-white/12 bg-white/75 dark:bg-white/[0.04] text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-white/[0.08]'
                      }`}
                    >
                      {level}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="fork-tools"
                  className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5"
                >
                  Available tools &amp; budget
                </label>
                <input
                  id="fork-tools"
                  type="text"
                  required
                  maxLength={200}
                  placeholder="e.g. Recycled cardboard, scissors, ₹200 / $5 budget"
                  value={forkTools}
                  onChange={(e) => setForkTools(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl glass-input text-sm"
                />
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                  Your forked steps are personalized privately and send +1 ripple to @{forkTarget.creator_handle}.
                </p>
              </div>

              {forkError && (
                <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{forkError}</p>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <LiquidGlassSurface
                  as="button"
                  variant="secondary"
                  onClick={() => setForkTarget(null)}
                  className="px-4 py-2 text-xs cursor-pointer"
                >
                  Cancel
                </LiquidGlassSurface>
                <LiquidGlassSurface
                  as="button"
                  type="submit"
                  variant="primary"
                  magnetic
                  disabled={forking}
                  className="px-5 py-2.5 text-xs cursor-pointer"
                >
                  {forking ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Adapting milestones...</span>
                    </>
                  ) : (
                    <>
                      <GitFork className="w-4 h-4" />
                      <span>Create My Path</span>
                    </>
                  )}
                </LiquidGlassSurface>
              </div>
            </form>
            </div>
          </LiquidGlassSurface>
        </div>
      )}

      {/* Offline Focus Timer Dialog */}
      {offlineSession && (
        <OfflineFocusTimer
          projectTitle={offlineSession.title}
          initialMinutes={offlineSession.minutes}
          steps={offlineSession.steps}
          onClose={() => setOfflineSession(null)}
        />
      )}
    </div>
  );
}
