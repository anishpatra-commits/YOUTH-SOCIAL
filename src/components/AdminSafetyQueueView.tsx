import { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, ShieldAlert, ShieldCheck, XCircle } from 'lucide-react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { SafetyCaseRecord } from '../lib/studyStorage';
import { reviewHeldSafetyCase, type CircleProjectDoc } from '../lib/sprint3Storage';
import { LiquidGlassSurface } from './LiquidGlassSurface';

export function AdminSafetyQueueView() {
  const { user } = useAuth();
  const [safetyCases, setSafetyCases] = useState<SafetyCaseRecord[]>([]);
  const [projectsById, setProjectsById] = useState<Map<string, CircleProjectDoc>>(new Map());
  const [notesByCaseId, setNotesByCaseId] = useState<Record<string, string>>({});
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;

    const unsubCases = onSnapshot(
      query(collection(db, 'safety_cases'), where('owner_id', '==', user.uid)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<SafetyCaseRecord, 'id'>) }))
          .sort((a, b) => (b.created_at?.toMillis() ?? 0) - (a.created_at?.toMillis() ?? 0));
        setSafetyCases(list);
        setLoading(false);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'safety_cases')
    );

    const unsubProjects = onSnapshot(
      query(collection(db, 'projects'), where('owner_id', '==', user.uid)),
      (snap) => {
        const map = new Map<string, CircleProjectDoc>();
        for (const d of snap.docs) {
          map.set(d.id, { id: d.id, ...(d.data() as Omit<CircleProjectDoc, 'id'>) });
        }
        setProjectsById(map);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'projects')
    );

    return () => {
      unsubCases();
      unsubProjects();
    };
  }, [user]);

  const pendingQueue = safetyCases.filter(
    (sc) =>
      sc.review_status === 'pending' ||
      (!sc.review_status && (sc.action_taken === 'held_bullying' || sc.action_taken === 'held_safety'))
  );

  const resolvedQueue = safetyCases.filter((sc) => !pendingQueue.some((p) => p.id === sc.id));

  const handleDecision = async (sc: SafetyCaseRecord, decision: 'approved' | 'rejected') => {
    setProcessingId(sc.id);
    setNotice(null);
    try {
      await reviewHeldSafetyCase({
        caseId: sc.id,
        projectId: sc.project_id,
        decision,
        reviewerNote: notesByCaseId[sc.id],
      });
      setNotice(
        decision === 'approved'
          ? 'Approved — if linked to a Circle project update, it is now live in the private circle.'
          : 'Rejected — update stays hidden from circle peers.'
      );
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div className="space-y-8">
      <LiquidGlassSurface variant="card" hoverTiltMax={1.5} className="p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4" />
              <span>Human Safety Console · Decisions API Escalation Queue</span>
            </p>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              Admin Safety Queue
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              Inspect held circle updates flagged for medium/uncertain risk, verify context, and approve or reject publication.
            </p>
          </div>

          <div className="px-4 py-2.5 rounded-[20px] liquid-glass-sub text-xs text-slate-700 dark:text-slate-200 font-mono tabular-nums shrink-0">
            Pending Holds: <strong className="text-indigo-700 dark:text-indigo-300">{pendingQueue.length}</strong>
          </div>
        </div>
      </LiquidGlassSurface>

      {notice && (
        <div className="p-4 rounded-2xl bg-emerald-500/12 border border-emerald-500/35 text-xs text-emerald-900 dark:text-emerald-200">
          {notice}
        </div>
      )}

      {/* Held Queue */}
      <LiquidGlassSurface as="section" variant="card" hoverTiltMax={1.5} className="p-6">
        <div className="space-y-4">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white border-b border-slate-200/70 dark:border-white/10 pb-3">
          Held Updates Awaiting Review
        </h2>

        {loading ? (
          <p className="py-6 text-sm text-slate-500 dark:text-slate-400">Loading safety queue...</p>
        ) : pendingQueue.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <CheckCircle2 className="w-8 h-8 text-emerald-500 dark:text-emerald-400 mx-auto" />
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              No held safety cases awaiting review
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Switch to Teen View → Circles and submit a borderline circle project update to test human moderation routing.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200/70 dark:divide-white/10">
            {pendingQueue.map((sc) => {
              const linkedProj = sc.project_id ? projectsById.get(sc.project_id) : undefined;
              return (
                <div key={sc.id} className="py-5 space-y-4">
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-300">
                          <ShieldAlert className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                          <span>{sc.action_taken.replace('_', ' ')}</span>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                          Risk {(sc.max_risk_score * 100).toFixed(0)}% · Conf {(sc.confidence * 100).toFixed(0)}%
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-500 dark:text-slate-400">{sc.target_type.replace('_', ' ')}</span>
                      </div>

                      <p className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                        Signals: {sc.flagged_reasons.join(' · ')}
                      </p>

                      {(sc.excerpt || linkedProj) && (
                        <div className="p-3.5 rounded-2xl glass-subcard space-y-1">
                          {linkedProj && (
                            <p className="text-xs font-bold text-slate-900 dark:text-white">
                              {linkedProj.title} ({linkedProj.circle_id})
                            </p>
                          )}
                          <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                            {linkedProj ? linkedProj.caption : sc.excerpt}
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={processingId === sc.id}
                        onClick={() => void handleDecision(sc, 'approved')}
                        className="px-4 py-2 rounded-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm cursor-pointer transition-colors"
                      >
                        {processingId === sc.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        <span>Approve &amp; Publish</span>
                      </button>

                      <button
                        type="button"
                        disabled={processingId === sc.id}
                        onClick={() => void handleDecision(sc, 'rejected')}
                        className="px-4 py-2 rounded-full bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm cursor-pointer transition-colors"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Reject</span>
                      </button>
                    </div>
                  </div>

                  <input
                    type="text"
                    maxLength={280}
                    placeholder="Optional moderator audit note..."
                    value={notesByCaseId[sc.id] ?? ''}
                    onChange={(e) =>
                      setNotesByCaseId((prev) => ({ ...prev, [sc.id]: e.target.value }))
                    }
                    className="w-full px-3.5 py-2 rounded-xl glass-input text-xs"
                  />
                </div>
              );
            })}
          </div>
        )}
        </div>
      </LiquidGlassSurface>

      {/* Immutable Audit History */}
      <LiquidGlassSurface as="section" variant="card" hoverTiltMax={1.5} className="p-6">
        <div className="space-y-3">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white border-b border-slate-200/70 dark:border-white/10 pb-3">
          Recent Moderation Audit Log
        </h2>
        {resolvedQueue.length === 0 ? (
          <p className="py-4 text-xs text-slate-500 dark:text-slate-400">No resolved safety actions logged yet.</p>
        ) : (
          <div className="divide-y divide-slate-200/70 dark:divide-white/10">
            {resolvedQueue.map((sc) => (
              <div key={sc.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="space-y-0.5">
                  <p className="font-semibold text-slate-900 dark:text-white">
                    {sc.flagged_reasons.join(' · ')}
                  </p>
                  {sc.reviewer_note && (
                    <p className="text-slate-600 dark:text-slate-300">Moderator note: {sc.reviewer_note}</p>
                  )}
                </div>
                <span
                  className={`px-3 py-1 rounded-full font-semibold ${
                    sc.review_status === 'approved'
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                      : 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border border-slate-500/25'
                  }`}
                >
                  {sc.review_status || sc.action_taken}
                </span>
              </div>
            ))}
          </div>
        )}
        </div>
      </LiquidGlassSurface>
    </div>
  );
}
