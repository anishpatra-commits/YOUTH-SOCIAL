import { useEffect, useState } from 'react';
import { CheckCircle2, Pause, Play, RotateCcw, Timer, X } from 'lucide-react';
import { LiquidGlassSurface } from './LiquidGlassSurface';

interface OfflineFocusTimerProps {
  projectTitle: string;
  initialMinutes?: number;
  steps?: string[];
  onClose: () => void;
}

export function OfflineFocusTimer({
  projectTitle,
  initialMinutes = 25,
  steps = [],
  onClose,
}: OfflineFocusTimerProps) {
  const totalSeconds = Math.max(5, initialMinutes) * 60;
  const [secondsLeft, setSecondsLeft] = useState(totalSeconds);
  const [running, setRunning] = useState(true);
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    if (!running || finished) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          setFinished(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [running, finished]);

  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;
  const pct = Math.round(((totalSeconds - secondsLeft) / totalSeconds) * 100);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Take It Offline Focus Sprint"
      className="fixed inset-0 z-50 bg-[#04060D]/80 backdrop-blur-xl flex items-center justify-center p-4"
    >
      <LiquidGlassSurface
        variant="modal"
        hoverTiltMax={1.5}
        className="max-w-lg w-full p-6 sm:p-8 text-slate-900 dark:text-slate-100"
      >
        <div className="space-y-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-[#0E6B76] dark:text-cyan-300 flex items-center gap-1.5">
                <Timer className="w-4 h-4" />
                <span>Offline Focus Launchpad</span>
              </p>
              <h2 className="mt-1 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                {projectTitle}
              </h2>
            </div>
            <LiquidGlassSurface
              as="button"
              variant="secondary"
              onClick={onClose}
              aria-label="Close focus timer"
              className="p-2 text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </LiquidGlassSurface>
          </div>

          <div className="py-7 px-4 rounded-[20px] bg-[#060914] border border-white/15 text-center space-y-3 shadow-inner relative overflow-hidden">
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(6,182,212,0.22),transparent_65%)] pointer-events-none"
            />
            {finished ? (
              <div className="relative space-y-2 py-2">
                <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
                <p className="text-lg font-bold text-white">
                  Offline sprint complete
                </p>
                <p className="text-xs text-slate-300">
                  Nice work stepping away from the feed to build or study in the real world.
                </p>
              </div>
            ) : (
              <div className="relative space-y-2">
                <p className="font-mono text-5xl font-bold tracking-tight text-white tabular-nums">
                  {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
                </p>
                <p className="text-xs text-slate-300">
                  Put your device aside and work offline · <span className="font-mono text-cyan-300">{pct}%</span> complete
                </p>
              </div>
            )}
          </div>

          {steps.length > 0 && (
            <div className="space-y-2 liquid-glass-sub rounded-[20px] p-4">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Offline session checklist
              </p>
              <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                {steps.slice(0, 4).map((step, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="font-mono text-[#0E6B76] dark:text-cyan-400 tabular-nums">0{i + 1}</span>
                    <span>{step}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200/70 dark:border-white/10">
            <div className="flex items-center gap-2">
              {!finished && (
                <LiquidGlassSurface
                  as="button"
                  variant="primary"
                  magnetic
                  onClick={() => setRunning((r) => !r)}
                  className="px-4 py-2 text-xs cursor-pointer"
                >
                  {running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{running ? 'Pause' : 'Resume'}</span>
                </LiquidGlassSurface>
              )}
              <LiquidGlassSurface
                as="button"
                variant="secondary"
                magnetic
                onClick={() => {
                  setSecondsLeft(totalSeconds);
                  setFinished(false);
                  setRunning(true);
                }}
                className="px-4 py-2 text-xs cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </LiquidGlassSurface>
            </div>

            <LiquidGlassSurface
              as="button"
              variant="secondary"
              onClick={onClose}
              className="px-4 py-2 text-xs cursor-pointer"
            >
              Return to ProofCraft
            </LiquidGlassSurface>
          </div>
        </div>
      </LiquidGlassSurface>
    </div>
  );
}
