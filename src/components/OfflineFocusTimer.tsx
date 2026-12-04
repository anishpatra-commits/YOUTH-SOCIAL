import { useEffect, useState } from 'react';
import { CheckCircle2, Pause, Play, RotateCcw, Timer, X } from 'lucide-react';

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
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="max-w-lg w-full bg-[#0F172A] text-slate-100 border border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-sky-400 flex items-center gap-1.5">
              <Timer className="w-4 h-4" />
              <span>Offline Focus Launchpad</span>
            </p>
            <h2 className="mt-1 text-xl font-semibold text-white">
              {projectTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close focus timer"
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="py-6 px-4 rounded-2xl bg-slate-900/90 border border-slate-800 text-center space-y-3">
          {finished ? (
            <div className="space-y-2 py-2">
              <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
              <p className="text-lg font-semibold text-white">
                Offline sprint complete
              </p>
              <p className="text-xs text-slate-400">
                Nice work stepping away from the feed to build or study in the real world.
              </p>
            </div>
          ) : (
            <>
              <p className="font-mono text-5xl font-semibold tracking-tight text-white tabular-nums">
                {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
              </p>
              <p className="text-xs text-slate-400">
                Put your device aside and work offline · {pct}% complete
              </p>
            </>
          )}
        </div>

        {steps.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-medium text-slate-400">
              Offline session checklist
            </p>
            <ul className="space-y-1.5 text-xs text-slate-300">
              {steps.slice(0, 4).map((step, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="font-mono text-sky-400 tabular-nums">0{i + 1}</span>
                  <span>{step}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
          <div className="flex items-center gap-2">
            {!finished && (
              <button
                type="button"
                onClick={() => setRunning((r) => !r)}
                className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                {running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{running ? 'Pause' : 'Resume'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setSecondsLeft(totalSeconds);
                setFinished(false);
                setRunning(true);
              }}
              className="px-3.5 py-2 rounded-xl border border-slate-700 hover:bg-slate-800 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-700 hover:bg-slate-800 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
          >
            Return to ProofCraft
          </button>
        </div>
      </div>
    </div>
  );
}
