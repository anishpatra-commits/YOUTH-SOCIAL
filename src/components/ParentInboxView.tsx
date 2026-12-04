import { useEffect, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Download,
  FileCheck2,
  Loader2,
  MessageCircleHeart,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  approveAchievementByParent,
  updateAchievementProofArtifact,
  type AchievementRecord,
  type SafetyCaseRecord,
  type StudyPostRecord,
  type StudySessionRecord,
} from '../lib/studyStorage';
import type { GoalDoc, KnowledgeNodeDoc } from '../lib/sprint2Storage';
import {
  appendConsentRecord,
  deleteAllTeenAndParentData,
  exportTeenDataJson,
  type CircleProjectDoc,
  type ConsentRecordDoc,
} from '../lib/sprint3Storage';
import {
  createEmptyUserStats,
  notifyParentVerifiedStat,
  subscribeToUserStats,
  type UserStatsDoc,
} from '../lib/statsStorage';
import { ProofCrestSvg } from './ProofCrestSvg';
import { ProofHeatmap } from './ProofHeatmap';

interface StarterItem {
  topic: string;
  prompt: string;
  why_it_works: string;
}

export function ParentInboxView() {
  const { user, profile, signOut, getIdToken } = useAuth();
  const [achievements, setAchievements] = useState<AchievementRecord[]>([]);
  const [safetyCases, setSafetyCases] = useState<SafetyCaseRecord[]>([]);
  const [sessions, setSessions] = useState<StudySessionRecord[]>([]);
  const [goals, setGoals] = useState<GoalDoc[]>([]);
  const [nodes, setNodes] = useState<KnowledgeNodeDoc[]>([]);
  const [studyPosts, setStudyPosts] = useState<StudyPostRecord[]>([]);
  const [circleProjects, setCircleProjects] = useState<CircleProjectDoc[]>([]);
  const [consents, setConsents] = useState<ConsentRecordDoc[]>([]);

  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [mintingId, setMintingId] = useState<string | null>(null);
  const [crestNotice, setCrestNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [starters, setStarters] = useState<StarterItem[]>([]);
  const [startersModel, setStartersModel] = useState<string | null>(null);
  const [loadingStarters, setLoadingStarters] = useState(false);
  const [startersError, setStartersError] = useState<string | null>(null);

  const [recordingConsent, setRecordingConsent] = useState(false);
  const [exportingData, setExportingData] = useState(false);
  const [privacyNotice, setPrivacyNotice] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletingData, setDeletingData] = useState(false);
  const [userStats, setUserStats] = useState<UserStatsDoc>(() => createEmptyUserStats('guest'));

  useEffect(() => {
    if (!user) return;

    const unsubAch = onSnapshot(
      query(collection(db, 'achievements'), where('owner_id', '==', user.uid)),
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
      query(collection(db, 'safety_cases'), where('owner_id', '==', user.uid)),
      (snap) => {
        const items = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<SafetyCaseRecord, 'id'>) }))
          .sort((a, b) => (b.created_at?.toMillis() ?? 0) - (a.created_at?.toMillis() ?? 0));
        setSafetyCases(items);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'safety_cases')
    );

    const unsubSessions = onSnapshot(
      query(collection(db, 'study_sessions'), where('owner_id', '==', user.uid)),
      (snap) => {
        setSessions(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StudySessionRecord, 'id'>) }))
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'study_sessions')
    );

    const unsubGoals = onSnapshot(
      query(collection(db, 'goals'), where('owner_id', '==', user.uid)),
      (snap) => {
        setGoals(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<GoalDoc, 'id'>) }))
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'goals')
    );

    const unsubNodes = onSnapshot(
      query(collection(db, 'knowledge_nodes'), where('owner_id', '==', user.uid)),
      (snap) => {
        setNodes(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<KnowledgeNodeDoc, 'id'>) }))
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'knowledge_nodes')
    );

    const unsubPosts = onSnapshot(
      query(collection(db, 'study_posts'), where('owner_id', '==', user.uid)),
      (snap) => {
        setStudyPosts(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StudyPostRecord, 'id'>) }))
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'study_posts')
    );

    const unsubProjects = onSnapshot(
      query(collection(db, 'projects'), where('owner_id', '==', user.uid)),
      (snap) => {
        setCircleProjects(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CircleProjectDoc, 'id'>) }))
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'projects')
    );

    const unsubConsents = onSnapshot(
      query(collection(db, 'consents'), where('parent_id', '==', user.uid)),
      (snap) => {
        const items = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ConsentRecordDoc, 'id'>) }))
          .sort((a, b) => (b.created_at?.toMillis() ?? 0) - (a.created_at?.toMillis() ?? 0));
        setConsents(items);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'consents')
    );

    const unsubStats = subscribeToUserStats(user.uid, setUserStats);

    return () => {
      unsubAch();
      unsubSafety();
      unsubSessions();
      unsubGoals();
      unsubNodes();
      unsubPosts();
      unsubProjects();
      unsubConsents();
      unsubStats();
    };
  }, [user]);

  const pendingMilestones = achievements.filter(
    (a) => a.verification_level === 'demonstrated'
  );
  const verifiedMilestones = achievements.filter(
    (a) => a.verification_level === 'parent'
  );

  const reportedCount = studyPosts.length + goals.length + circleProjects.filter((p) => !p.id.startsWith('seed_')).length;
  const demonstratedCount = pendingMilestones.length;
  const parentVerifiedCount = verifiedMilestones.length;
  const totalTierCount = Math.max(1, reportedCount + demonstratedCount + parentVerifiedCount);
  const recoveryWinsCount = Math.max(
    achievements.filter((a) => a.recovery_used).length,
    sessions.filter((s) => s.recovery_completed).length
  );

  const handleApprove = async (ach: AchievementRecord) => {
    setApprovingId(ach.id);
    setCrestNotice(null);
    try {
      let proofSvg = ach.proof_artifact_svg ?? '';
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
          proof_artifact_svg?: string;
          cryptographic_hash?: string;
          badge_error?: string;
        };
        if (badgeData.cryptographic_hash) {
          nextHash = badgeData.cryptographic_hash;
        }
        if (badgeData.proof_artifact_svg) {
          proofSvg = badgeData.proof_artifact_svg;
        } else if (badgeData.badge_error) {
          setCrestNotice(badgeData.badge_error);
        }
      } catch {
        setCrestNotice('Milestone approved; custom crest generation was skipped.');
      }

      await approveAchievementByParent({
        achievementId: ach.id,
        parentNote: notesById[ach.id] || 'Great focus and clear understanding!',
        proofArtifactSvg: proofSvg,
        cryptographicHash: nextHash,
        achievement: ach,
      });

      void notifyParentVerifiedStat({
        getIdToken,
        achievementId: ach.id,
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
        proof_artifact_svg?: string;
        cryptographic_hash?: string;
        badge_error?: string;
      };
      if (data.proof_artifact_svg && data.cryptographic_hash) {
        await updateAchievementProofArtifact({
          achievementId: ach.id,
          proofArtifactSvg: data.proof_artifact_svg,
          cryptographicHash: data.cryptographic_hash,
          achievement: ach,
        });
      } else if (data.badge_error) {
        setCrestNotice(data.badge_error);
      }
    } finally {
      setMintingId(null);
    }
  };

  const handleGenerateStarters = async () => {
    setLoadingStarters(true);
    setStartersError(null);
    try {
      const token = await getIdToken();
      const resp = await fetch('/api/parent/conversation-starters', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          teen_handle: profile?.display_handle || 'Learner',
          milestones: achievements.slice(0, 6).map((a) => ({
            title: a.title,
            subject: a.subject,
            concept_tags: a.concept_tags,
            verification_level: a.verification_level,
            recovery_used: a.recovery_used,
          })),
          forked_goals: goals.slice(0, 4).map((g) => ({
            title: g.title,
            category: g.category,
          })),
        }),
      });
      const data = (await resp.json()) as {
        starters?: StarterItem[];
        model_used?: string;
        error?: string;
      };
      if (!resp.ok) {
        setStartersError(data.error || 'Could not draft conversation starters right now.');
        return;
      }
      setStarters(data.starters ?? []);
      setStartersModel(data.model_used ?? null);
    } catch (err) {
      setStartersError(
        err instanceof Error ? err.message : 'Unable to reach Gemini Conversation Starters.'
      );
    } finally {
      setLoadingStarters(false);
    }
  };

  const handleRecordConsent = async (status: 'granted' | 'withdrawn', purpose: string) => {
    if (!user) return;
    setRecordingConsent(true);
    setPrivacyNotice(null);
    try {
      await appendConsentRecord({
        parentId: user.uid,
        teenId: user.uid,
        purpose,
        policyVersion: 'DPDP-2025.2 / COPPA-2025',
        status,
      });
      setPrivacyNotice(`Logged "${status}" consent entry for "${purpose}".`);
    } finally {
      setRecordingConsent(false);
    }
  };

  const handleExportJson = async () => {
    if (!user) return;
    setExportingData(true);
    setPrivacyNotice(null);
    try {
      const jsonText = await exportTeenDataJson(user.uid);
      const blob = new Blob([jsonText], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `proofcraft-teen-data-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setPrivacyNotice('Downloaded complete DPDP/COPPA Teen Data JSON export.');
    } catch (err) {
      setPrivacyNotice(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExportingData(false);
    }
  };

  const handleDeleteAllData = async () => {
    if (!user) return;
    setDeletingData(true);
    setPrivacyNotice(null);
    try {
      await deleteAllTeenAndParentData(user.uid);
      await signOut();
    } catch (err) {
      setPrivacyNotice(
        err instanceof Error ? err.message : 'Unable to complete data deletion.'
      );
      setDeletingData(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Weekly Growth Digest + 3-Tier Visual Separation (Slate / Cyan / Warm Amber) */}
      <section className="glass-panel rounded-3xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/70 dark:border-white/10 pb-4">
          <div>
            <p className="text-xs font-semibold text-[#0E6B76] dark:text-sky-400">
              Parent Trust Hub · Weekly Growth Digest
            </p>
            <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
              Calm Momentum Snapshot (Not a Spy Tool)
            </h1>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>DPDP &amp; COPPA Consent Active</span>
          </span>
        </div>

        {/* Digest Metrics */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="p-4 rounded-2xl glass-subcard">
            <p className="text-xs text-slate-500 dark:text-slate-400">Days Committed</p>
            <p className="mt-1 font-mono text-2xl font-bold text-amber-600 dark:text-amber-400 tabular-nums">
              {userStats.total_days_committed}d
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 font-mono tabular-nums">
              {userStats.current_proof_streak}d streak · {userStats.rest_shields_available} shields
            </p>
          </div>
          <div className="p-4 rounded-2xl glass-subcard">
            <p className="text-xs text-slate-500 dark:text-slate-400">Mastered Concepts</p>
            <p className="mt-1 font-mono text-2xl font-bold text-[#0E6B76] dark:text-sky-400 tabular-nums">
              {nodes.length}
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">Stars in Constellation</p>
          </div>
          <div className="p-4 rounded-2xl glass-subcard">
            <p className="text-xs text-slate-500 dark:text-slate-400">Forked Projects</p>
            <p className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
              {goals.length}
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">Self-tailored roadmaps</p>
          </div>
          <div className="p-4 rounded-2xl glass-subcard">
            <p className="text-xs text-slate-500 dark:text-slate-400">Recovery Wins</p>
            <p className="mt-1 font-mono text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {Math.max(recoveryWinsCount, userStats.bounce_back_recoveries)}
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">Persisted on hard topics</p>
          </div>
          <div className="p-4 rounded-2xl glass-subcard">
            <p className="text-xs text-slate-500 dark:text-slate-400">Safety Holds Logged</p>
            <p className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
              {safetyCases.length}
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">PII / kindness protections</p>
          </div>
        </div>

        {/* Mirrored Commitment Heatmap (Privacy-Safe: No raw notes or quiz drafts) */}
        <div className="glass-subcard rounded-2xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Commitment Heatmap (Privacy-Safe Mirror)
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Shows verified study days and Rest-Shielded days without exposing raw notes or missed question details.
              </p>
            </div>
            <span className="font-mono text-xs text-[#0E6B76] dark:text-sky-300 tabular-nums">
              Best streak: {userStats.best_proof_streak}d
            </span>
          </div>
          <ProofHeatmap dailyActivity={userStats.daily_activity} privacySafe={true} compact={true} />
        </div>

        {/* Distinct Color Indicators: Slate (Reported) / Cyan (AI-Demonstrated) / Warm Amber (Parent-Verified) */}
        <div className="space-y-3 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-slate-800 dark:text-slate-200">
              Evidence Mix: Reported vs. AI-Demonstrated vs. Parent-Verified
            </span>
            <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              {reportedCount} Reported · {demonstratedCount} AI-Demonstrated · {parentVerifiedCount} Verified
            </span>
          </div>

          <div className="h-3 w-full rounded-full bg-slate-200/80 dark:bg-white/10 overflow-hidden flex">
            {reportedCount > 0 && (
              <div
                style={{ width: `${(reportedCount / totalTierCount) * 100}%` }}
                className="bg-slate-400 dark:bg-slate-500 h-full"
                title={`Reported (${reportedCount})`}
              />
            )}
            {demonstratedCount > 0 && (
              <div
                style={{ width: `${(demonstratedCount / totalTierCount) * 100}%` }}
                className="bg-[#0EA5E9] h-full"
                title={`AI-Demonstrated (${demonstratedCount})`}
              />
            )}
            {parentVerifiedCount > 0 && (
              <div
                style={{ width: `${(parentVerifiedCount / totalTierCount) * 100}%` }}
                className="bg-amber-500 h-full"
                title={`Parent-Verified (${parentVerifiedCount})`}
              />
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px]">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-500/12 border border-slate-400/30 text-slate-700 dark:text-slate-300 font-medium">
              <span className="w-2 h-2 rounded-full bg-slate-400 dark:bg-slate-400" />
              <span>Reported (Goals &amp; Logs)</span>
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-sky-500/12 border border-sky-400/35 text-[#0E6B76] dark:text-sky-300 font-semibold">
              <span className="w-2 h-2 rounded-full bg-[#0EA5E9]" />
              <span>AI-Demonstrated (Quiz / 90s Oral)</span>
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-400/35 text-amber-800 dark:text-amber-300 font-semibold">
              <span className="w-2 h-2 rounded-full bg-amber-500" />
              <span>Parent-Verified (Confirmed)</span>
            </span>
          </div>
        </div>
      </section>

      {/* Dinner-Table Conversation Starters */}
      <section className="glass-panel rounded-3xl p-6 sm:p-8 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200/70 dark:border-white/10 pb-4">
          <div>
            <p className="text-xs font-semibold text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
              <MessageCircleHeart className="w-4 h-4" />
              <span>Warm Family Connection · Zero Micromanaging</span>
            </p>
            <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
              Dinner-Table Conversation Starters
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              Drafted from verified milestones and forked projects—never raw notes or wrong quiz answers.
            </p>
          </div>

          <button
            type="button"
            disabled={loadingStarters}
            onClick={() => void handleGenerateStarters()}
            className="px-4 py-2.5 glass-pill-secondary text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            {loadingStarters ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Drafting 3 Prompts...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4 text-amber-500 dark:text-amber-400" />
                <span>Draft 3 Conversation Starters</span>
              </>
            )}
          </button>
        </div>

        {startersError && (
          <p className="p-3.5 rounded-2xl bg-amber-500/15 border border-amber-500/35 text-xs text-amber-900 dark:text-amber-200">
            {startersError}
          </p>
        )}

        {starters.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
            Click “Draft 3 Conversation Starters” to generate positive dinner-table prompts anchored in this week’s milestones.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {starters.map((s, idx) => (
              <div
                key={idx}
                className="p-4 rounded-2xl border border-amber-500/30 bg-amber-500/10 backdrop-blur-xl space-y-2"
              >
                <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">{s.topic}</p>
                <p className="text-sm font-semibold text-slate-900 dark:text-white leading-relaxed">
                  “{s.prompt}”
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">{s.why_it_works}</p>
              </div>
            ))}
          </div>
        )}
        {startersModel && (
          <p className="text-[11px] font-mono text-slate-400 dark:text-slate-500">
            Generated privately (`store: false`) via {startersModel}
          </p>
        )}
      </section>

      {crestNotice && (
        <div className="p-4 rounded-2xl bg-amber-500/15 border border-amber-500/35 text-xs text-amber-900 dark:text-amber-200">
          {crestNotice}
        </div>
      )}

      {/* Selective Verification Inbox */}
      <section className="glass-panel rounded-3xl p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200/70 dark:border-white/10">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              Selective Verification Inbox
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              Approve demonstrated milestones in 1 click without policing every study session.
            </p>
          </div>
          <span className="font-mono text-xs font-semibold text-[#0E6B76] dark:text-sky-400 tabular-nums">
            {pendingMilestones.length} awaiting confirmation
          </span>
        </div>

        {loading ? (
          <p className="py-8 text-sm text-slate-500 dark:text-slate-400">Loading verification inbox...</p>
        ) : pendingMilestones.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <CheckCircle2 className="w-8 h-8 text-slate-400 dark:text-slate-500 mx-auto" />
            <p className="text-sm font-semibold text-slate-800 dark:text-white">
              Your verification inbox is clear
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Switch to Teen View at the top to complete a Study Proof quiz or 90s Oral Defense. Passing queues a Demonstrated milestone here.
            </p>
          </div>
        ) : (
          <div className="mt-4 divide-y divide-slate-200/70 dark:divide-white/10">
            {pendingMilestones.map((ach) => (
              <div key={ach.id} className="py-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="flex items-start gap-4">
                    <div className="shimmer-crest-frame shrink-0">
                      <ProofCrestSvg
                        svgMarkup={ach.proof_artifact_svg}
                        title={ach.title}
                        isParentVerified={false}
                        className="w-16 h-16 rounded-[14px] bg-[#070C1A] shrink-0 overflow-hidden"
                        iconClassName="w-7 h-7"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1 font-semibold text-[#0E6B76] dark:text-sky-300">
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
                            <span className="text-emerald-700 dark:text-emerald-300 font-semibold">
                              Persisted through recovery pass
                            </span>
                          </>
                        )}
                      </div>
                      <h3 className="text-lg font-bold text-slate-900 dark:text-white">{ach.title}</h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        Demonstrated concepts: {ach.concept_tags.join(' · ')}
                      </p>
                      <p className="font-mono text-[11px] text-slate-400 dark:text-slate-500">
                        Hash {ach.cryptographic_hash.slice(0, 16)}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={approvingId === ach.id}
                    onClick={() => handleApprove(ach)}
                    className="px-5 py-2.5 rounded-full bg-gradient-to-b from-amber-500 to-amber-600 hover:brightness-110 active:scale-[0.98] disabled:opacity-60 text-white text-sm font-semibold border border-white/25 shadow-[0_8px_24px_rgba(245,158,11,0.28),inset_0_1px_0_rgba(255,255,255,0.4)] flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap shrink-0"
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
                    className="w-full px-3.5 py-2 rounded-xl glass-input text-xs"
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Verified Milestones & Safety Transparency */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="glass-panel rounded-3xl p-6">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white pb-3 border-b border-slate-200/70 dark:border-white/10">
            Recently Verified Milestones
          </h2>
          {verifiedMilestones.length === 0 ? (
            <p className="py-6 text-xs text-slate-500 dark:text-slate-400">No milestones verified yet.</p>
          ) : (
            <div className="mt-3 divide-y divide-slate-200/70 dark:divide-white/10">
              {verifiedMilestones.map((ach) => (
                <div key={ach.id} className="py-3.5 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="shimmer-crest-frame shrink-0">
                      <ProofCrestSvg
                        svgMarkup={ach.proof_artifact_svg}
                        title={ach.title}
                        isParentVerified={true}
                        className="w-12 h-12 rounded-[14px] bg-[#070C1A] shrink-0 overflow-hidden"
                        iconClassName="w-5 h-5"
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-white">{ach.title}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                        {ach.subject} · Score {ach.quiz_score}%
                      </p>
                      <p className="font-mono text-[10px] text-slate-400 dark:text-slate-500 truncate">
                        Hash {ach.cryptographic_hash.slice(0, 16)}
                      </p>
                      {ach.parent_note && (
                        <p className="text-xs text-amber-700 dark:text-amber-300 mt-1">“{ach.parent_note}”</p>
                      )}
                      {!ach.proof_artifact_svg && (
                        <button
                          type="button"
                          disabled={mintingId === ach.id}
                          onClick={() => void handleMintExisting(ach)}
                          className="mt-1.5 text-[11px] font-semibold text-[#0E6B76] dark:text-sky-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>{mintingId === ach.id ? 'Minting crest...' : 'Mint Custom Crest'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-300 shrink-0">
                    <CheckCircle2 className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    <span>Verified</span>
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="glass-panel rounded-3xl p-6">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white pb-3 border-b border-slate-200/70 dark:border-white/10">
            Safety Shield Transparency Log
          </h2>
          {safetyCases.length === 0 ? (
            <p className="py-6 text-xs text-slate-500 dark:text-slate-400">
              No privacy or safety holds triggered. Personal contact details, school names, and unkind language are blocked automatically before saving.
            </p>
          ) : (
            <div className="mt-3 divide-y divide-slate-200/70 dark:divide-white/10">
              {safetyCases.map((sc) => (
                <div key={sc.id} className="py-3.5 flex items-start gap-3">
                  <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      {sc.flagged_reasons.join(' · ')}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Action: {sc.action_taken.replace('_', ' ')} · Target: {sc.target_type.replace('_', ' ')}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* DPDP Act 2023 & COPPA 2025 Privacy & Data Controls */}
      <section className="glass-panel rounded-3xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200/70 dark:border-white/10 pb-4">
          <div>
            <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
              <FileCheck2 className="w-4 h-4" />
              <span>DPDP Act 2023 &amp; COPPA 2025 Compliance Controls</span>
            </p>
            <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
              Consent Audit Log, Data Export &amp; Account Erasure
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={exportingData}
              onClick={() => void handleExportJson()}
              className="px-4 py-2 glass-pill-secondary text-xs flex items-center gap-1.5 cursor-pointer"
            >
              {exportingData ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5 text-[#0E6B76] dark:text-sky-400" />
              )}
              <span>Export Teen Data (JSON)</span>
            </button>

            <button
              type="button"
              onClick={() => setConfirmDeleteOpen((v) => !v)}
              className="px-4 py-2 rounded-full border border-rose-400/40 bg-rose-500/12 hover:bg-rose-500/20 text-xs font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete Account &amp; Study Data</span>
            </button>
          </div>
        </div>

        {privacyNotice && (
          <div className="p-3.5 rounded-2xl bg-emerald-500/12 border border-emerald-500/35 text-xs text-emerald-900 dark:text-emerald-200">
            {privacyNotice}
          </div>
        )}

        {confirmDeleteOpen && (
          <div className="p-4 rounded-2xl bg-rose-500/12 border border-rose-500/35 space-y-3">
            <p className="text-xs font-bold text-rose-900 dark:text-rose-200">
              Confirm Permanent Erasure (DPDP Right to Erasure)
            </p>
            <p className="text-xs text-rose-800 dark:text-rose-200/90 leading-relaxed">
              This removes your teen’s profile, study sessions, forked paths, Knowledge Constellation nodes, achievements, and public Growth Passport verification hashes from Firestore, then signs out.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={deletingData}
                onClick={() => void handleDeleteAllData()}
                className="px-4 py-2 rounded-full bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                {deletingData && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{deletingData ? 'Erasing Study Data...' : 'Yes, Delete All Study Data'}</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(false)}
                className="px-4 py-2 glass-pill-secondary text-xs cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 space-y-3">
            <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
              Record Versioned Consent Action (Append-Only)
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={recordingConsent}
                onClick={() =>
                  void handleRecordConsent('granted', 'Study Proof AI (store: false) & Circles')
                }
                className="px-4 py-2 glass-pill-primary text-xs cursor-pointer"
              >
                Grant Study Proof + Circles (v2025.2)
              </button>
              <button
                type="button"
                disabled={recordingConsent}
                onClick={() =>
                  void handleRecordConsent('withdrawn', 'Age-Banded Circle Sharing')
                }
                className="px-4 py-2 glass-pill-secondary text-xs cursor-pointer"
              >
                Withdraw Circle Sharing
              </button>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              All student Interactions API calls enforce <code className="font-mono">store: false</code> and 30-day upload TTLs.
            </p>
          </div>

          <div className="lg:col-span-7 space-y-2">
            <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
              Parental Consent Audit Trail ({consents.length})
            </p>
            {consents.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                Default demo guardian verification active. Click “Grant Study Proof + Circles” to append a timestamped consent record.
              </p>
            ) : (
              <div className="divide-y divide-slate-200/70 dark:divide-white/10 glass-subcard rounded-2xl px-4">
                {consents.slice(0, 6).map((c) => (
                  <div key={c.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="font-semibold text-slate-800 dark:text-slate-200">{c.purpose}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">{c.policy_version}</p>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full font-semibold text-[11px] ${
                        c.status === 'granted'
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                          : 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30'
                      }`}
                    >
                      {c.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
