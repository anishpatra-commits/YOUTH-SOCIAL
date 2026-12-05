import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Building2,
  CheckCircle2,
  Loader2,
  ShieldCheck,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  removeVerifiedParentLink,
  removeVerifiedSchoolLink,
  respondToLinkRequest,
  subscribeToIncomingLinkRequests,
  subscribeToStudentParentLinks,
  subscribeToStudentSchoolLinks,
  type LinkVerificationDoc,
  type ParentLinkDoc,
  type SchoolLinkDoc,
} from '../lib/linkStorage';

export function LinkRequestsBell() {
  const { user, getIdToken } = useAuth();
  const [open, setOpen] = useState(false);
  const [incoming, setIncoming] = useState<LinkVerificationDoc[]>([]);
  const [parentLinks, setParentLinks] = useState<ParentLinkDoc[]>([]);
  const [schoolLinks, setSchoolLinks] = useState<SchoolLinkDoc[]>([]);
  const [actingId, setActingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!user) return;
    const u1 = subscribeToIncomingLinkRequests(user.uid, setIncoming);
    const u2 = subscribeToStudentParentLinks(user.uid, setParentLinks);
    const u3 = subscribeToStudentSchoolLinks(user.uid, setSchoolLinks);
    return () => {
      u1();
      u2();
      u3();
    };
  }, [user]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [open]);

  const pendingRequests = incoming.filter((req) => req.status === 'pending');

  const handleDecision = async (requestId: string, decision: 'confirm' | 'reject') => {
    setActingId(requestId);
    setNotice(null);
    try {
      const res = await respondToLinkRequest(getIdToken, requestId, decision);
      setNotice(
        res.status === 'verified'
          ? `Link confirmed! Your ${res.requester_role === 'school' ? 'school' : 'parent'} can now view your verified milestones and commitment heatmap.`
          : 'Request declined. No data was shared.'
      );
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to update request.');
    } finally {
      setActingId(null);
    }
  };

  return (
    <div ref={panelRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Link Requests"
        title="Link Requests from Parents or Schools"
        className={`relative px-2.5 py-1.5 rounded-full glass-subcard text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-all active:scale-95 ${
          pendingRequests.length > 0
            ? 'border-cyan-400/55 text-[#0E6B76] dark:text-cyan-300 shadow-[0_0_18px_rgba(6,182,212,0.28)]'
            : 'text-slate-700 dark:text-slate-200'
        }`}
      >
        <Bell className="w-3.5 h-3.5" />
        <span className="hidden 2xl:inline">Requests</span>
        {pendingRequests.length > 0 && (
          <span className="px-1.5 py-0.5 rounded-full bg-cyan-500 text-white font-mono text-[10px] font-bold leading-none tabular-nums">
            {pendingRequests.length}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed sm:absolute right-4 sm:right-0 top-20 sm:top-12 w-[calc(100vw-2rem)] sm:w-96 glass-modal liquid-specular-rim p-5 shadow-2xl z-50 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200/70 dark:border-white/10 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Link Requests &amp; Connections
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Only approved Parents &amp; Schools can see your verified progress.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="p-1.5 rounded-full hover:bg-slate-200/60 dark:hover:bg-white/10 text-slate-500 dark:text-slate-300 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {notice && (
            <p className="p-2.5 rounded-xl bg-sky-500/12 border border-sky-500/30 text-[11px] text-[#0E6B76] dark:text-sky-200">
              {notice}
            </p>
          )}

          <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Pending Requests ({pendingRequests.length})
            </p>
            {pendingRequests.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                No pending Parent or School verification requests right now.
              </p>
            ) : (
              pendingRequests.map((req) => (
                <div key={req.id} className="glass-subcard rounded-2xl p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider ${
                          req.requester_role === 'school'
                            ? 'text-emerald-700 dark:text-emerald-300'
                            : 'text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {req.requester_role === 'school' ? (
                          <Building2 className="w-3 h-3" />
                        ) : (
                          <Users className="w-3 h-3" />
                        )}
                        <span>
                          {req.requester_role === 'school' ? 'School / Educator' : 'Parent / Guardian'}
                        </span>
                      </span>
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        {req.requester_institution || req.requester_name}
                      </p>
                      {req.requester_institution && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Requested by {req.requester_name}
                        </p>
                      )}
                    </div>
                    <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                      {req.delivery_mode === 'email' ? 'OTP Email' : 'In-App'}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={actingId === req.id}
                      onClick={() => void handleDecision(req.id, 'confirm')}
                      className="flex-1 px-3 py-1.5 glass-pill-primary text-xs flex items-center justify-center gap-1 cursor-pointer"
                    >
                      {actingId === req.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                      <span>Confirm Link</span>
                    </button>
                    <button
                      type="button"
                      disabled={actingId === req.id}
                      onClick={() => void handleDecision(req.id, 'reject')}
                      className="px-3 py-1.5 glass-pill-secondary text-xs text-rose-700 dark:text-rose-300 flex items-center gap-1 cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Decline</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {(parentLinks.length > 0 || schoolLinks.length > 0) && (
            <div className="pt-3 border-t border-slate-200/70 dark:border-white/10 space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                <span>Verified Connections</span>
              </p>
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {parentLinks.map((pl) => (
                  <div
                    key={pl.id}
                    className="flex items-center justify-between gap-2 text-xs py-1.5 px-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25"
                  >
                    <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                      Parent: {pl.parent_name || 'Verified Parent'}
                    </span>
                    <button
                      type="button"
                      onClick={() => void removeVerifiedParentLink(pl.id)}
                      className="text-[10px] font-semibold text-rose-600 dark:text-rose-300 hover:underline cursor-pointer shrink-0"
                    >
                      Unlink
                    </button>
                  </div>
                ))}
                {schoolLinks.map((sl) => (
                  <div
                    key={sl.id}
                    className="flex items-center justify-between gap-2 text-xs py-1.5 px-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25"
                  >
                    <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                      School: {sl.institution_name}
                    </span>
                    <button
                      type="button"
                      onClick={() => void removeVerifiedSchoolLink(sl.id)}
                      className="text-[10px] font-semibold text-rose-600 dark:text-rose-300 hover:underline cursor-pointer shrink-0"
                    >
                      Leave
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
