import { FormEvent, useEffect, useState } from 'react';
import {
  Award,
  Building2,
  CheckCircle2,
  Clock,
  Flame,
  KeyRound,
  Loader2,
  MailCheck,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  removeVerifiedSchoolLink,
  sendStudentVerificationCode,
  subscribeToLinkedStudentSnapshot,
  subscribeToOutgoingLinkRequests,
  subscribeToSchoolLinks,
  verifyStudentOtpCode,
  type LinkedStudentSnapshotDoc,
  type LinkVerificationDoc,
  type SchoolLinkDoc,
} from '../lib/linkStorage';
import {
  createEmptyUserStats,
  subscribeToUserStats,
  type UserStatsDoc,
} from '../lib/statsStorage';
import { LiquidGlassSurface } from './LiquidGlassSurface';
import { ScrollProgressBar, ScrollReveal } from './ScrollReveal';

export function SchoolPortalView() {
  const { user, profile, getIdToken } = useAuth();
  const [identifierInput, setIdentifierInput] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sendSuccess, setSendSuccess] = useState<{
    message: string;
    devCode?: string;
    requestId: string;
  } | null>(null);

  const [outgoingRequests, setOutgoingRequests] = useState<LinkVerificationDoc[]>([]);
  const [schoolLinks, setSchoolLinks] = useState<SchoolLinkDoc[]>([]);
  const [otpInputs, setOtpInputs] = useState<Record<string, string>>({});
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const [statsByStudent, setStatsByStudent] = useState<Record<string, UserStatsDoc>>({});
  const [snapshotsByStudent, setSnapshotsByStudent] = useState<
    Record<string, LinkedStudentSnapshotDoc | null>
  >({});

  useEffect(() => {
    if (!user) return;
    const u1 = subscribeToOutgoingLinkRequests(user.uid, setOutgoingRequests);
    const u2 = subscribeToSchoolLinks(user.uid, setSchoolLinks);
    return () => {
      u1();
      u2();
    };
  }, [user]);

  useEffect(() => {
    const verifiedLinks = schoolLinks.filter((l) => l.relationship_status === 'verified');
    if (verifiedLinks.length === 0) {
      setStatsByStudent({});
      setSnapshotsByStudent({});
      return;
    }

    const unsubs: Array<() => void> = [];
    for (const link of verifiedLinks) {
      unsubs.push(
        subscribeToUserStats(link.student_uid, (st) => {
          setStatsByStudent((prev) => ({ ...prev, [link.student_uid]: st }));
        })
      );
      unsubs.push(
        subscribeToLinkedStudentSnapshot(link.student_uid, (snap) => {
          setSnapshotsByStudent((prev) => ({ ...prev, [link.student_uid]: snap }));
        })
      );
    }
    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [schoolLinks]);

  const pendingInvites = outgoingRequests.filter(
    (r) => r.requester_role === 'school' && r.status === 'pending'
  );
  const verifiedRoster = schoolLinks.filter((l) => l.relationship_status === 'verified');

  const handleSendInvite = async (e: FormEvent) => {
    e.preventDefault();
    if (!identifierInput.trim()) return;
    setSending(true);
    setSendError(null);
    setSendSuccess(null);
    try {
      const res = await sendStudentVerificationCode(getIdToken, identifierInput);
      setSendSuccess({
        requestId: res.request_id,
        devCode: res.dev_preview_code,
        message:
          res.delivery_mode === 'email'
            ? `Sent a 6-digit verification code to ${res.student_name} (@${res.student_id_name}). Enter the code once shared or let the student confirm in-app.`
            : `Invitation sent to @${res.student_id_name}'s in-app Link Requests bell. Enter the 6-digit verification code or ask the student to confirm.`,
      });
      setIdentifierInput('');
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Unable to send verification code.');
    } finally {
      setSending(false);
    }
  };

  const handleVerifyCode = async (requestId: string) => {
    const code = (otpInputs[requestId] || '').trim();
    if (!/^\d{6}$/.test(code)) {
      setVerifyError('Enter the exact 6-digit verification code.');
      return;
    }
    setVerifyingId(requestId);
    setVerifyError(null);
    try {
      const res = await verifyStudentOtpCode(getIdToken, requestId, code);
      setOtpInputs((prev) => ({ ...prev, [requestId]: '' }));
      setSendSuccess({
        requestId,
        message: `Verified! @${res.student_id_name} (${res.student_name}) is now included in your School Circle roster.`,
      });
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setVerifyingId(null);
    }
  };

  return (
    <div className="space-y-8">
      <ScrollProgressBar />
      {/* Institution Header */}
      <ScrollReveal yOffset={18}>
      <LiquidGlassSurface as="section" variant="card" hoverTiltMax={1.5} className="p-6 sm:p-8">
        <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/70 dark:border-white/10 pb-4">
          <div>
            <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
              <Building2 className="w-4 h-4" />
              <span>School &amp; Educator Portal</span>
              {profile?.school_code && (
                <span className="font-mono px-2 py-0.5 rounded-full bg-emerald-500/12 border border-emerald-500/30 text-[11px]">
                  {profile.school_code}
                </span>
              )}
            </p>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              {profile?.institution_name || 'School Learning Circle'}
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              Educator: {profile?.full_name || profile?.display_handle} ({profile?.display_handle})
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>OTP-Verified Roster · Zero Open DMs</span>
          </span>
        </div>

        {/* Include Student Form */}
        <div className="liquid-glass-sub rounded-[20px] p-5 space-y-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-[#0E6B76] dark:text-cyan-400" />
              <span>Include Student via 6-Digit Verification Code</span>
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
              Enter your student’s registered email address or <code className="font-mono">@id_name</code>. No student data is visible until verified.
            </p>
          </div>

          <form onSubmit={handleSendInvite} className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              required
              value={identifierInput}
              onChange={(e) => setIdentifierInput(e.target.value)}
              placeholder="student@school.edu or @aryan_builds"
              className="flex-1 px-4 py-2.5 rounded-xl glass-input text-sm"
            />
            <LiquidGlassSurface
              as="button"
              type="submit"
              variant="primary"
              magnetic
              disabled={sending || !identifierInput.trim()}
              className="px-5 py-2.5 text-xs cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              {sending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Sending Code...</span>
                </>
              ) : (
                <>
                  <MailCheck className="w-4 h-4" />
                  <span>Send Verification Code</span>
                </>
              )}
            </LiquidGlassSurface>
          </form>

          {sendError && (
            <p className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-800 dark:text-rose-200">
              {sendError}
            </p>
          )}

          {sendSuccess && (
            <div className="p-3.5 rounded-2xl bg-sky-500/12 border border-sky-500/35 space-y-1.5 text-xs text-[#0E6B76] dark:text-sky-200">
              <p className="font-medium">{sendSuccess.message}</p>
              {sendSuccess.devCode && (
                <p className="font-mono text-[11px] bg-white/60 dark:bg-black/30 px-3 py-1.5 rounded-lg inline-block">
                  Dev-mode fallback preview (SMTP not configured): Code{' '}
                  <strong className="text-slate-900 dark:text-white tracking-widest">
                    {sendSuccess.devCode}
                  </strong>
                </p>
              )}
            </div>
          )}
        </div>
        </div>
      </LiquidGlassSurface>
      </ScrollReveal>

      {/* Pending Invitations */}
      {pendingInvites.length > 0 && (
        <ScrollReveal>
        <LiquidGlassSurface as="section" variant="card" hoverTiltMax={1.5} className="p-6 sm:p-8">
          <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200/70 dark:border-white/10 pb-3">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-500" />
              <span>Pending Student Verifications ({pendingInvites.length})</span>
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Data locked until student verifies
            </span>
          </div>

          {verifyError && (
            <p className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-800 dark:text-rose-200">
              {verifyError}
            </p>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {pendingInvites.map((req) => (
              <div key={req.id} className="glass-subcard rounded-2xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-slate-900 dark:text-white">
                      {req.student_name}
                    </p>
                    <p className="font-mono text-xs text-[#0E6B76] dark:text-sky-300">
                      @{req.student_id_name}
                    </p>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                    Pending Verification
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <KeyRound className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="6-digit OTP"
                      value={otpInputs[req.id] ?? ''}
                      onChange={(e) =>
                        setOtpInputs((prev) => ({
                          ...prev,
                          [req.id]: e.target.value.replace(/\D/g, '').slice(0, 6),
                        }))
                      }
                      className="w-full pl-9 pr-3 py-2 rounded-xl glass-input font-mono text-sm tracking-widest"
                    />
                  </div>
                  <LiquidGlassSurface
                    as="button"
                    variant="primary"
                    magnetic
                    disabled={verifyingId === req.id}
                    onClick={() => void handleVerifyCode(req.id)}
                    className="px-4 py-2 text-xs cursor-pointer whitespace-nowrap disabled:opacity-50"
                  >
                    {verifyingId === req.id ? 'Verifying...' : 'Verify Code'}
                  </LiquidGlassSurface>
                </div>
              </div>
            ))}
          </div>
          </div>
        </LiquidGlassSurface>
        </ScrollReveal>
      )}

      {/* Verified School Circle Roster */}
      <ScrollReveal>
      <LiquidGlassSurface as="section" variant="card" hoverTiltMax={1.5} className="p-6 sm:p-8">
        <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/70 dark:border-white/10 pb-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Users className="w-5 h-5 text-[#0E6B76] dark:text-sky-400" />
              <span>Verified School Circle Roster ({verifiedRoster.length})</span>
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
              Calm mastery snapshot across verified students—no public rankings or open DMs.
            </p>
          </div>
        </div>

        {verifiedRoster.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <Sparkles className="w-8 h-8 text-slate-400 dark:text-slate-500 mx-auto" />
            <p className="text-sm font-semibold text-slate-800 dark:text-white">
              No verified students in your School Circle yet
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Use “Include Student” above to invite a student by email or @id_name and verify with their 6-digit code.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {verifiedRoster.map((member, idx) => {
              const st = statsByStudent[member.student_uid] ?? createEmptyUserStats(member.student_uid);
              const snap = snapshotsByStudent[member.student_uid];
              const verifiedBadgesCount =
                snap?.achievements_summary.filter((a) => a.verification_level === 'parent').length ?? 0;

              return (
                <ScrollReveal key={member.id} delay={(idx % 2) * 0.06} className="h-full">
                <LiquidGlassSurface
                  variant="subcard"
                  pressable
                  hoverTiltMax={4}
                  pressTiltMax={7}
                  className="p-5 h-full"
                >
                  <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-bold text-slate-900 dark:text-white">
                          {snap?.full_name || member.student_name}
                        </h3>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                          Verified
                        </span>
                      </div>
                      <p className="font-mono text-xs text-[#0E6B76] dark:text-sky-300 mt-0.5">
                        @{member.student_id_name} · {snap ? `Ages ${snap.age_band}` : 'Student'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void removeVerifiedSchoolLink(member.id)}
                      className="text-[11px] font-semibold text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-300 cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5 text-center">
                    <div className="p-2.5 rounded-xl bg-white/50 dark:bg-white/[0.04] border border-slate-200/70 dark:border-white/10">
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">Streak</p>
                      <p className="font-mono text-base font-bold text-amber-600 dark:text-amber-400 flex items-center justify-center gap-1 mt-0.5">
                        <Flame className="w-3.5 h-3.5" />
                        <span>{st.current_proof_streak}d</span>
                      </p>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white/50 dark:bg-white/[0.04] border border-slate-200/70 dark:border-white/10">
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">Concepts</p>
                      <p className="font-mono text-base font-bold text-[#0E6B76] dark:text-sky-400 mt-0.5">
                        {snap?.concepts_count ?? st.concepts_mastered_count}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white/50 dark:bg-white/[0.04] border border-slate-200/70 dark:border-white/10">
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">Verified</p>
                      <p className="font-mono text-base font-bold text-emerald-600 dark:text-emerald-400 flex items-center justify-center gap-1 mt-0.5">
                        <Award className="w-3.5 h-3.5" />
                        <span>{verifiedBadgesCount}</span>
                      </p>
                    </div>
                  </div>

                  {snap && snap.achievements_summary.length > 0 && (
                    <div className="pt-2 border-t border-slate-200/70 dark:border-white/10 space-y-1">
                      <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Latest Milestone
                      </p>
                      <p className="text-xs font-medium text-slate-800 dark:text-slate-200 flex items-center gap-1.5 truncate">
                        <CheckCircle2 className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                        <span className="truncate">
                          {snap.achievements_summary[0].title} ({snap.achievements_summary[0].quiz_score}%)
                        </span>
                      </p>
                    </div>
                  )}
                  </div>
                </LiquidGlassSurface>
                </ScrollReveal>
              );
            })}
          </div>
        )}
        </div>
      </LiquidGlassSurface>
      </ScrollReveal>
    </div>
  );
}
