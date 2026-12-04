import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowRight, Flame, Shield, Sparkles, Timer, X } from 'lucide-react';
import type { UserStatsDoc } from '../lib/statsStorage';

interface FluidCloudCapsuleProps {
  stats: UserStatsDoc;
  onOpenProgress: () => void;
  onOpenStudyProof: () => void;
  onOpenCircles: () => void;
}

export function FluidCloudCapsule({
  stats,
  onOpenProgress,
  onOpenStudyProof,
  onOpenCircles,
}: FluidCloudCapsuleProps) {
  const [expanded, setExpanded] = useState(false);
  const prefersReducedMotion = useReducedMotion();
  const containerRef = useRef<HTMLDivElement | null>(null);

  const todayKey = new Date().toISOString().slice(0, 10);
  const todayEntry = stats.daily_activity[todayKey];
  const activeToday = Boolean(
    todayEntry && todayEntry.status === 'active' && todayEntry.actions_count > 0
  );

  useEffect(() => {
    if (!expanded) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setExpanded(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [expanded]);

  return (
    <div ref={containerRef} className="relative">
      <motion.button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        whileTap={prefersReducedMotion ? undefined : { scale: 0.95 }}
        transition={{ type: 'spring', stiffness: 450, damping: 24, mass: 0.7 }}
        aria-expanded={expanded}
        aria-label="Open Fluid Cloud live activity capsule"
        title="Fluid Cloud · Proof Streak & Activity"
        className={`relative px-3 py-1.5 rounded-full border text-xs font-mono font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
          stats.current_proof_streak > 0
            ? 'bg-amber-500/18 dark:bg-[#090D1A]/85 border-amber-400/50 text-amber-800 dark:text-amber-300 shadow-[0_0_22px_rgba(245,158,11,0.28),inset_0_1px_0_rgba(255,255,255,0.34)]'
            : 'bg-white/75 dark:bg-[#090D1A]/80 border-slate-200/80 dark:border-white/20 text-slate-800 dark:text-slate-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.3)]'
        }`}
      >
        <Flame
          className={`w-3.5 h-3.5 ${
            stats.current_proof_streak > 0
              ? 'text-amber-500 dark:text-amber-400'
              : 'text-cyan-600 dark:text-cyan-400'
          }`}
        />
        <span className="tabular-nums">{stats.current_proof_streak}d</span>
        {stats.rest_shields_available > 0 && (
          <span className="inline-flex items-center gap-0.5 text-[10px] text-[#0E6B76] dark:text-cyan-300 pl-1.5 border-l border-slate-300/70 dark:border-white/15">
            <Shield className="w-3 h-3" />
            <span className="tabular-nums">{stats.rest_shields_available}</span>
          </span>
        )}
      </motion.button>

      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.9, y: -6 }
            }
            animate={
              prefersReducedMotion
                ? { opacity: 1 }
                : { opacity: 1, scale: 1, y: 0 }
            }
            exit={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.92, y: -4 }
            }
            transition={{ type: 'spring', stiffness: 420, damping: 24, mass: 0.72 }}
            className="fixed sm:absolute right-4 sm:right-0 top-20 sm:top-12 w-[calc(100vw-2rem)] sm:w-80 glass-modal p-4 z-50 space-y-3.5 origin-top-right"
          >
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200/70 dark:border-white/12">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-full bg-gradient-to-br from-cyan-400 to-blue-600 flex items-center justify-center shadow-[0_0_16px_rgba(6,182,212,0.4)]">
                  <Flame className="w-3.5 h-3.5 text-white" />
                </span>
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    Fluid Cloud · Live Proof
                  </p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">
                    {activeToday
                      ? `${todayEntry?.actions_count ?? 1} verified proof today`
                      : 'Ready for today’s verified proof'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setExpanded(false)}
                aria-label="Close Fluid Cloud"
                className="p-1.5 rounded-full hover:bg-slate-200/70 dark:hover:bg-white/10 text-slate-500 dark:text-slate-300 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="glass-subcard p-2.5">
                <p className="text-[10px] text-slate-500 dark:text-slate-400">Streak</p>
                <p className="font-mono text-base font-bold text-amber-600 dark:text-amber-300 tabular-nums mt-0.5">
                  {stats.current_proof_streak}d
                </p>
              </div>
              <div className="glass-subcard p-2.5">
                <p className="text-[10px] text-slate-500 dark:text-slate-400">Shields</p>
                <p className="font-mono text-base font-bold text-cyan-700 dark:text-cyan-300 tabular-nums mt-0.5">
                  {stats.rest_shields_available}/2
                </p>
              </div>
              <div className="glass-subcard p-2.5">
                <p className="text-[10px] text-slate-500 dark:text-slate-400">Lifetime</p>
                <p className="font-mono text-base font-bold text-emerald-700 dark:text-emerald-300 tabular-nums mt-0.5">
                  {stats.total_days_committed}d
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => {
                  setExpanded(false);
                  onOpenStudyProof();
                }}
                className="w-full px-3.5 py-2.5 glass-pill-primary text-xs flex items-center justify-between cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Start Study Proof / 90s Voice</span>
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setExpanded(false);
                    onOpenProgress();
                  }}
                  className="px-3 py-2 glass-pill-secondary text-[11px] flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Flame className="w-3.5 h-3.5 text-amber-400" />
                  <span>365d Grid</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExpanded(false);
                    onOpenCircles();
                  }}
                  className="px-3 py-2 glass-pill-secondary text-[11px] flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Timer className="w-3.5 h-3.5 text-emerald-400" />
                  <span>25m Co-Op</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
