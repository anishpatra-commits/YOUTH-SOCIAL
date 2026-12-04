import { useEffect, useState } from 'react';
import { Award, CheckCircle2, Loader2, ShieldAlert, ShieldCheck, Sparkles } from 'lucide-react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  approveAchievementByParent,
  updateAchievementProofArtifact,
  type AchievementRecord,
  type SafetyCaseRecord,
} from '../lib/studyStorage';

export function ParentInboxView() {
  const { user, getIdToken } = useAuth();
  const [achievements, setAchievements] = useState<AchievementRecord[]>([]);
  const [safetyCases, setSafetyCases] = useState<SafetyCaseRecord[]>([]);
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [mintingId, setMintingId] = useState<string | null>(null);
  const [crestNotice, setCrestNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;

    const achQuery = query(
      collection(db, 'achievements'),
      where('owner_id', '==', user.uid)
    );
    const safetyQuery = query(
      collection(db, 'safety_cases'),
      where('owner_id', '==', user.uid)
    );

    const unsubAch = onSnapshot(
      achQuery,
      (snap) => {
        const items = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<AchievementRecord, 'id'>) }))
          .sort((a, b) => (b.issued_at?.toMillis() ?? 0) - (a.issued_at?.toMillis() ?? 0));
        setAchievements(items);
        setLoading(false);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'achievements')
    );

    const unsubSafety = onSnapshot(
      safetyQuery,
      (snap) => {
        const items = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<SafetyCaseRecord, 'id'>) }))
          .sort((a, b) => (b.created_at?.toMillis() ?? 0) - (a.created_at?.toMillis() ?? 0));
        setSafetyCases(items);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'safety_cases')
    );

    return () => {
      unsubAch();
      unsubSafety();
    };
  }, [user]);

  const pendingMilestones = achievements.filter(
    (a) => a.verification_level === 'demonstrated'
  );
  const verifiedMilestones = achievements.filter(
    (a) => a.verification_level === 'parent'
  );

  const handleApprove = async (ach: AchievementRecord) => {
    setApprovingId(ach.id);
    setCrestNotice(null);
    try {
      let proofUrl = ach.proof_artifact_url ?? '';
      let nextHash = ach.cryptographic_hash;

      try {
        const token = await getIdToken();
        const badgeResp = await fetch('/api/achievements/mint-badge', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            achievement_id: ach.id,
            title: ach.title,
            subject: ach.subject,
            concept_tags: ach.concept_tags,
            verification_level: 'parent',
            quiz_score: ach.quiz_score,
            recovery_used: ach.recovery_used,
          }),
        });
        const badgeData = (await badgeResp.json()) as {
          proof_artifact_url?: string;
          cryptographic_hash?: string;
          badge_error?: string;
        };
        if (badgeData.cryptographic_hash) {
          nextHash = badgeData.cryptographic_hash;
        }
        if (badgeData.proof_artifact_url) {
          proofUrl = badgeData.proof_artifact_url;
        } else if (badgeData.badge_error) {
          setCrestNotice(badgeData.badge_error);
        }
      } catch {
        setCrestNotice('Milestone approved; custom crest image generation was skipped.');
      }

      await approveAchievementByParent({
        achievementId: ach.id,
        parentNote: notesById[ach.id] || 'Great focus and clear understanding!',
        proofArtifactUrl: proofUrl,
        cryptographicHash: nextHash,
      });
    } finally {
      setApprovingId(null);
    }
  };

  const handleMintExisting = async (ach: AchievementRecord) => {
    setMintingId(ach.id);
    setCrestNotice(null);
    try {
      const token = await getIdToken();
      const resp = await fetch('/api/achievements/mint-badge', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          achievement_id: ach.id,
          title: ach.title,
          subject: ach.subject,
          concept_tags: ach.concept_tags,
          verification_level: ach.verification_level,
          quiz_score: ach.quiz_score,
          recovery_used: ach.recovery_used,
        }),
      });
      const data = (await resp.json()) as {
        proof_artifact_url?: string;
        cryptographic_hash?: string;
        badge_error?: string;
      };
      if (data.proof_artifact_url && data.cryptographic_hash) {
        await updateAchievementProofArtifact({
          achievementId: ach.id,
          proofArtifactUrl: data.proof_artifact_url,
          cryptographicHash: data.cryptographic_hash,
        });
      } else if (data.badge_error) {
        setCrestNotice(data.badge_error);
      }
    } finally {
      setMintingId(null);
    }
  };

  return (
    <div className="space-y-8">
      {/* Calm Parent Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs text-slate-500">Awaiting 1-Click Approval</p>
          <p className="mt-1.5 text-2xl font-semibold text-[#0E6B76] tabular-nums">
            {pendingMilestones.length}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Demonstrated through grounded Study Proof
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs text-slate-500">Parent-Verified Total</p>
          <p className="mt-1.5 text-2xl font-semibold text-amber-700 tabular-nums">
            {verifiedMilestones.length}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Locked into your teen’s milestone record
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs text-slate-500">Safety Shield Blocks</p>
          <p className="mt-1.5 text-2xl font-semibold text-slate-900 tabular-nums">
            {safetyCases.length}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Automatic privacy and kindness holds
          </p>
        </div>
      </div>

      {crestNotice && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
          {crestNotice}
        </div>
      )}

      {/* Selective Verification Inbox */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-100">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900">
              Parent Verification Inbox
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Review high-value demonstrated milestones without reading raw study notes or micromanaging.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>DPDP &amp; COPPA Consent Active</span>
          </span>
        </div>

        {loading ? (
          <p className="py-8 text-sm text-slate-500">Loading verification inbox...</p>
        ) : pendingMilestones.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <CheckCircle2 className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-medium text-slate-700">
              Your verification inbox is clear
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Switch to Teen View at the top to complete a Study Proof quiz or 90s Oral Defense. Passing mints a Demonstrated milestone here for 1-click approval.
            </p>
          </div>
        ) : (
          <div className="mt-4 divide-y divide-slate-100">
            {pendingMilestones.map((ach) => (
              <div key={ach.id} className="py-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="flex items-start gap-4">
                    {ach.proof_artifact_url ? (
                      <img
                        src={ach.proof_artifact_url}
                        alt={`Proof crest for ${ach.title}`}
                        className="w-16 h-16 rounded-xl border border-slate-200 object-cover shrink-0 bg-[#0F172A]"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-xl bg-[#0F172A] border border-slate-700 flex items-center justify-center shrink-0">
                        <Award className="w-7 h-7 text-sky-400" />
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1 font-semibold text-[#0E6B76]">
                          <Award className="w-3.5 h-3.5" />
                          <span>AI-Demonstrated</span>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{ach.subject}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">Score {ach.quiz_score}%</span>
                        {ach.recovery_used && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-emerald-700 font-medium">
                              Persisted through recovery pass
                            </span>
                          </>
                        )}
                      </div>
                      <h2 className="text-lg font-semibold text-slate-900">
                        {ach.title}
                      </h2>
                      <p className="text-xs text-slate-600">
                        Demonstrated concepts: {ach.concept_tags.join(' · ')}
                      </p>
                      <p className="font-mono text-[11px] text-slate-400">
                        Hash {ach.cryptographic_hash.slice(0, 16)}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={approvingId === ach.id}
                    onClick={() => handleApprove(ach)}
                    className="px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {approvingId === ach.id ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Verifying &amp; Minting...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Approve Milestone</span>
                      </>
                    )}
                  </button>
                </div>

                <div>
                  <input
                    type="text"
                    maxLength={280}
                    placeholder="Optional encouraging note (e.g., Proud of how you stuck with photosynthesis!)"
                    value={notesById[ach.id] ?? ''}
                    onChange={(e) =>
                      setNotesById((prev) => ({ ...prev, [ach.id]: e.target.value }))
                    }
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/70 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500/25 focus:border-amber-600"
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Verified Milestones & Safety Transparency */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-2xl p-6">
          <h2 className="text-lg font-semibold text-slate-900 pb-3 border-b border-slate-100">
            Recently Verified Milestones
          </h2>
          {verifiedMilestones.length === 0 ? (
            <p className="py-6 text-xs text-slate-500">
              No milestones verified yet.
            </p>
          ) : (
            <div className="mt-3 divide-y divide-slate-100">
              {verifiedMilestones.map((ach) => (
                <div key={ach.id} className="py-3.5 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    {ach.proof_artifact_url ? (
                      <img
                        src={ach.proof_artifact_url}
                        alt={`Verified crest for ${ach.title}`}
                        className="w-12 h-12 rounded-xl border border-amber-200 object-cover shrink-0 bg-[#0F172A]"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-[#0F172A] border border-amber-500/40 flex items-center justify-center shrink-0">
                        <Award className="w-5 h-5 text-amber-400" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">{ach.title}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {ach.subject} · Score {ach.quiz_score}%
                      </p>
                      <p className="font-mono text-[10px] text-slate-400 truncate">
                        Hash {ach.cryptographic_hash.slice(0, 16)}
                      </p>
                      {ach.parent_note && (
                        <p className="text-xs text-amber-800 mt-1">“{ach.parent_note}”</p>
                      )}
                      {!ach.proof_artifact_url && (
                        <button
                          type="button"
                          disabled={mintingId === ach.id}
                          onClick={() => void handleMintExisting(ach)}
                          className="mt-1.5 text-[11px] font-medium text-[#0E6B76] hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>{mintingId === ach.id ? 'Minting crest...' : 'Mint Custom Crest'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800 shrink-0">
                    <CheckCircle2 className="w-4 h-4 text-amber-600" />
                    <span>Verified</span>
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-6">
          <h2 className="text-lg font-semibold text-slate-900 pb-3 border-b border-slate-100">
            Safety Shield Transparency Log
          </h2>
          {safetyCases.length === 0 ? (
            <p className="py-6 text-xs text-slate-500">
              No privacy or safety holds triggered. Personal contact details, school names, and unkind language are blocked automatically before saving.
            </p>
          ) : (
            <div className="mt-3 divide-y divide-slate-100">
              {safetyCases.map((sc) => (
                <div key={sc.id} className="py-3.5 flex items-start gap-3">
                  <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-medium text-slate-900">
                      {sc.flagged_reasons.join(' · ')}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Action: {sc.action_taken.replace('_', ' ')} · Target: {sc.target_type.replace('_', ' ')}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
