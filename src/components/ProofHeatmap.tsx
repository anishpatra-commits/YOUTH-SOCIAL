import { useMemo, useState } from 'react';
import { Shield } from 'lucide-react';
import type { DailyActivityEntry } from '../lib/statsStorage';

interface HeatmapCell {
  dateKey: string;
  label: string;
  inRange: boolean;
  entry: DailyActivityEntry | null;
}

interface ProofHeatmapProps {
  dailyActivity: Record<string, DailyActivityEntry>;
  privacySafe?: boolean;
  compact?: boolean;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatUtcDateKey(dt: Date): string {
  return dt.toISOString().slice(0, 10);
}

function formatReadableUtcDate(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  return dt.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function getBreakdownLabel(key: string): string {
  if (key === 'quiz') return 'Study Proof Quiz';
  if (key === 'live_oral') return '90s Live Oral Defense';
  if (key === 'coop_sprint') return '25m Co-Op Focus Sprint';
  if (key === 'parent_verified') return 'Parent-Verified Milestone';
  return key;
}

function cellVisualClass(entry: DailyActivityEntry | null, inRange: boolean): string {
  if (!inRange) {
    return 'opacity-0 pointer-events-none';
  }
  if (!entry) {
    return 'bg-slate-200/75 dark:bg-white/[0.06] border-slate-300/60 dark:border-white/10 hover:border-slate-400 dark:hover:border-cyan-300/45';
  }
  if (entry.status === 'shielded') {
    return 'bg-slate-300/80 dark:bg-slate-300/30 border-slate-400/75 dark:border-slate-200/50 shadow-[0_0_8px_rgba(226,232,240,0.32)]';
  }
  const lvl = entry.intensity_level;
  if (lvl >= 4) {
    return 'bg-amber-500 dark:bg-amber-400 border-amber-300/85 shadow-[0_0_12px_rgba(245,158,11,0.58)]';
  }
  if (lvl === 3) {
    return 'bg-[#06B6D4] dark:bg-cyan-400 border-cyan-300/80 shadow-[0_0_10px_rgba(6,182,212,0.5)]';
  }
  if (lvl === 2) {
    return 'bg-[#0E6B76]/85 dark:bg-teal-400/75 border-teal-300/60 shadow-[0_0_6px_rgba(20,184,166,0.3)]';
  }
  return 'bg-teal-500/45 dark:bg-teal-500/40 border-teal-400/50';
}

export function ProofHeatmap({
  dailyActivity,
  privacySafe = false,
  compact = false,
}: ProofHeatmapProps) {
  const todayKey = useMemo(() => formatUtcDateKey(new Date()), []);

  const { weeks, monthLabels, activeCount365, shieldedCount365 } = useMemo(() => {
    const [ty, tm, td] = todayKey.split('-').map(Number);
    const todayUtc = new Date(Date.UTC(ty, (tm || 1) - 1, td || 1));
    const startWindow = new Date(todayUtc);
    startWindow.setUTCDate(startWindow.getUTCDate() - 364);

    // Align grid start to Sunday on or before startWindow
    const gridStart = new Date(startWindow);
    gridStart.setUTCDate(gridStart.getUTCDate() - gridStart.getUTCDay());

    const weeksList: HeatmapCell[][] = [];
    const monthPositions: Array<{ col: number; label: string }> = [];
    let lastMonth = -1;
    let activeTotal = 0;
    let shieldedTotal = 0;

    const cursor = new Date(gridStart);
    let colIdx = 0;

    while (cursor <= todayUtc) {
      const column: HeatmapCell[] = [];
      for (let row = 0; row < 7; row += 1) {
        const key = formatUtcDateKey(cursor);
        const inRange = cursor >= startWindow && cursor <= todayUtc;
        const entry = inRange ? (dailyActivity[key] ?? null) : null;

        if (inRange) {
          const m = cursor.getUTCMonth();
          if (m !== lastMonth && row === 0) {
            monthPositions.push({ col: colIdx, label: MONTH_NAMES[m] });
            lastMonth = m;
          }
          if (entry?.status === 'shielded') {
            shieldedTotal += 1;
          } else if (entry && entry.actions_count > 0) {
            activeTotal += 1;
          }
        }

        column.push({
          dateKey: key,
          label: formatReadableUtcDate(key),
          inRange,
          entry,
        });
        cursor.setUTCDate(cursor.getUTCDate() + 1);
      }
      weeksList.push(column);
      colIdx += 1;
    }

    return {
      weeks: weeksList,
      monthLabels: monthPositions,
      activeCount365: activeTotal,
      shieldedCount365: shieldedTotal,
    };
  }, [dailyActivity, todayKey]);

  const [hoveredCell, setHoveredCell] = useState<HeatmapCell | null>(null);
  const inspectedCell = hoveredCell ?? {
    dateKey: todayKey,
    label: formatReadableUtcDate(todayKey),
    inRange: true,
    entry: dailyActivity[todayKey] ?? null,
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3 text-slate-600 dark:text-slate-300">
          <span>
            <strong className="font-mono text-slate-900 dark:text-white tabular-nums">
              {activeCount365}
            </strong>{' '}
            verified proof day{activeCount365 === 1 ? '' : 's'} in the past 365 days
          </span>
          {shieldedCount365 > 0 && (
            <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-300">
              <Shield className="w-3.5 h-3.5 text-slate-400" />
              <span className="font-mono tabular-nums">{shieldedCount365}</span> rest-shielded
            </span>
          )}
        </div>

        {/* Color Legend */}
        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
          <span>Rest</span>
          <span className="w-3 h-3 rounded-[3px] bg-slate-200/75 dark:bg-white/[0.06] border border-slate-300/60 dark:border-white/10" />
          <span
            title="Rest-Shielded day"
            className="w-3 h-3 rounded-[3px] bg-slate-300/80 dark:bg-slate-400/30 border border-slate-400/75 dark:border-slate-300/50"
          />
          <span className="w-3 h-3 rounded-[3px] bg-teal-500/45 dark:bg-teal-500/35 border border-teal-500/45" />
          <span className="w-3 h-3 rounded-[3px] bg-[#0E6B76]/80 dark:bg-teal-400/70 border border-teal-400/60" />
          <span className="w-3 h-3 rounded-[3px] bg-[#0EA5E9] dark:bg-sky-400 border border-sky-300/75" />
          <span className="w-3 h-3 rounded-[3px] bg-amber-500 dark:bg-amber-400 border border-amber-300/85" />
          <span>High Effort</span>
        </div>
      </div>

      {/* Scroll-safe 53-week Contribution Grid */}
      <div className="overflow-x-auto pb-1">
        <div className="inline-block min-w-full">
          {!compact && (
            <div className="flex items-center pl-7 mb-1.5 h-4 relative text-[10px] font-mono text-slate-400 dark:text-slate-500">
              {monthLabels.map((m) => (
                <span
                  key={`${m.col}-${m.label}`}
                  style={{ left: `${28 + m.col * 15}px` }}
                  className="absolute whitespace-nowrap"
                >
                  {m.label}
                </span>
              ))}
            </div>
          )}

          <div className="flex items-start gap-1.5">
            {!compact && (
              <div className="flex flex-col justify-between h-[102px] py-[1px] text-[10px] font-mono text-slate-400 dark:text-slate-500 pr-1 select-none">
                <span>Mon</span>
                <span>Wed</span>
                <span>Fri</span>
              </div>
            )}

            <div
              className="grid grid-flow-col gap-[3px]"
              role="grid"
              aria-label="365-day Proof Grid commitment heatmap"
            >
              {weeks.map((week, wIdx) => (
                <div key={wIdx} className="grid grid-rows-7 gap-[3px]">
                  {week.map((cell) => (
                    <button
                      key={cell.dateKey}
                      type="button"
                      disabled={!cell.inRange}
                      onMouseEnter={() => setHoveredCell(cell)}
                      onFocus={() => setHoveredCell(cell)}
                      aria-label={
                        cell.entry?.status === 'shielded'
                          ? `${cell.label}: Rest Shield preserved streak`
                          : cell.entry
                          ? `${cell.label}: ${cell.entry.actions_count} verified proof actions`
                          : `${cell.label}: No verified proof logged`
                      }
                      className={`w-[12px] h-[12px] rounded-[3px] border transition-transform duration-150 ${
                        cell.inRange ? 'hover:scale-125 focus:scale-125 focus:outline-none focus:ring-1 focus:ring-sky-400 cursor-pointer' : ''
                      } ${cellVisualClass(cell.entry, cell.inRange)}`}
                    />
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Live Inspected Day Breakdown Bar */}
      <div className="liquid-glass-sub rounded-[20px] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-mono font-semibold text-slate-900 dark:text-white">
            {inspectedCell.label}
          </span>
          <span className="text-slate-400">·</span>
          {inspectedCell.entry?.status === 'shielded' ? (
            <span className="inline-flex items-center gap-1 font-semibold text-slate-600 dark:text-slate-300">
              <Shield className="w-3.5 h-3.5 text-slate-400" />
              <span>Rest Shield Applied (Streak Preserved)</span>
            </span>
          ) : inspectedCell.entry && inspectedCell.entry.actions_count > 0 ? (
            <span className="font-semibold text-[#0E6B76] dark:text-sky-300">
              {inspectedCell.entry.actions_count} verified proof
              {inspectedCell.entry.actions_count === 1 ? '' : 's'} · Intensity{' '}
              {inspectedCell.entry.intensity_level}/4
            </span>
          ) : (
            <span className="text-slate-500 dark:text-slate-400">
              No verified proof logged
            </span>
          )}
        </div>

        {!privacySafe &&
          inspectedCell.entry &&
          inspectedCell.entry.status !== 'shielded' &&
          Object.keys(inspectedCell.entry.breakdown ?? {}).length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
              {Object.entries(inspectedCell.entry.breakdown).map(([k, count]) => (
                <span
                  key={k}
                  className="px-2 py-0.5 rounded-full bg-white/70 dark:bg-white/[0.08] border border-slate-200/80 dark:border-white/10 font-mono"
                >
                  {getBreakdownLabel(k)} ×{count}
                </span>
              ))}
            </div>
          )}
      </div>
    </div>
  );
}
