import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Clock,
  Download,
  FileCheck2,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  MailCheck,
  MessageCircleHeart,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { collection, doc, getDoc, onSnapshot, query, where } from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  approveAchievementByParent,
  updateAchievementProofArtifact,
  type AchievementCategory,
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
import {
  removeVerifiedParentLink,
  sendStudentVerificationCode,
  subscribeToLinkedStudentSnapshot,
  subscribeToOutgoingLinkRequests,
  subscribeToParentLinks,
  verifyStudentOtpCode,
  type LinkedStudentSnapshotDoc,
  type LinkVerificationDoc,
  type ParentLinkDoc,
} from '../lib/linkStorage';
import { ProofCrestSvg } from './ProofCrestSvg';
import { ProofHeatmap } from './ProofHeatmap';
import { LiquidGlassSurface } from './LiquidGlassSurface';
import { ScrollProgressBar, ScrollReveal } from './ScrollReveal';

interface StarterItem {
  topic: string;
  prompt: string;
  why_it_works: string;
}

export function ParentInboxView() {
  const { user, profile, isLocalDemoEnabled, signOut, getIdToken } = useAuth();

  // Linking state
  const [parentLinks, setParentLinks] = useState<ParentLinkDoc[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<LinkVerificationDoc[]>([]);
  const [selectedChildUid, setSelectedChildUid] = useState<string | null>(null);
  const [childIdentifier, setChildIdentifier] = useState('');
  const [sendingCode, setSendingCode] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [linkNotice, setLinkNotice] = useState<{ message: string; devCode?: string } | null>(null);
  const [otpInputs, setOtpInputs] = useState<Record<string, string>>({});
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  // Active child data
  const [linkedSnapshot, setLinkedSnapshot] = useState<LinkedStudentSnapshotDoc | null>(null);
  const [achievements, setAchievements] = useState<AchievementRecord[]>([]);
  const [safetyCases, setSafetyCases] = useState<SafetyCaseRecord[]>([]);
  const [sessions, setSessions] = useState<StudySessionRecord[]>([]);
  const [goals, setGoals] = useState<GoalDoc[]>([]);
  const [nodes, setNodes] = useState<KnowledgeNodeDoc[]>([]);
  const [studyPosts, setStudyPosts] = useState<StudyPostRecord[]>([]);
  const [circleProjects, setCircleProjects] = useState<CircleProjectDoc[]>([]);
  const [consents, setConsents] = useState<ConsentRecordDoc[]>([]);
  const [userStats, setUserStats] = useState<UserStatsDoc>(() => createEmptyUserStats('guest'));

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

  // Subscribe to verified parent_links & outgoing OTP invites
  useEffect(() => {
    if (!user) return;
    const u1 = subscribeToParentLinks(user.uid, setParentLinks);
    const u2 = subscribeToOutgoingLinkRequests(user.uid, setOutgoingRequests);
    return () => {
      u1();
      u2();
    };
  }, [user]);

  const realVerifiedChildren = useMemo(
    () =>
      parentLinks.filter(
        (l) => !l.demo_mode && l.teen_id !== user?.uid && l.relationship_status === 'verified'
      ),
    [parentLinks, user?.uid]
  );
  const hasDemoSelfLink =
    Boolean(isLocalDemoEnabled) &&
    profile?.role === 'student' &&
    parentLinks.some((l) => l.demo_mode && l.teen_id === user?.uid && l.relationship_status === 'verified');

  // Auto-select the first verified real child or demo self-preview if available
  useEffect(() => {
    if (!user) {
      setSelectedChildUid(null);
      return;
    }
    const validIds = new Set<string>(realVerifiedChildren.map((c) => c.teen_id));
    if (hasDemoSelfLink) validIds.add(user.uid);

    if (selectedChildUid && validIds.has(selectedChildUid)) {
      return;
    }
    if (realVerifiedChildren.length > 0) {
      setSelectedChildUid(realVerifiedChildren[0].teen_id);
    } else if (hasDemoSelfLink) {
      setSelectedChildUid(user.uid);
    } else {
      setSelectedChildUid(null);
      setLoading(false);
    }
  }, [user, realVerifiedChildren, hasDemoSelfLink, selectedChildUid]);

  const isViewingSelfDemo = Boolean(user && selectedChildUid === user.uid && hasDemoSelfLink);
  const isViewingLinkedChild = Boolean(
    user &&
      selectedChildUid &&
      selectedChildUid !== user.uid &&
      realVerifiedChildren.some((c) => c.teen_id === selectedChildUid)
  );
  const activeChildUid = isViewingSelfDemo || isViewingLinkedChild ? selectedChildUid : null;
  const activeChildMeta = realVerifiedChildren.find((c) => c.teen_id === activeChildUid);

  // Load child data (either self-demo listeners OR verified-only linked child snapshot + individual gets)
  useEffect(() => {
    if (!user || !activeChildUid) {
      setAchievements([]);
      setSafetyCases([]);
      setSessions([]);
      setGoals([]);
      setNodes([]);
      setStudyPosts([]);
      setCircleProjects([]);
      setLinkedSnapshot(null);
      setUserStats(createEmptyUserStats('guest'));
      setLoading(false);
      return;
    }

    setLoading(true);

    const unsubConsents = onSnapshot(
      query(collection(db, 'consents'), where('parent_id', '==', user.uid)),
      (snap) => {
        const items = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ConsentRecordDoc, 'id'>) }))
          .filter((c) => c.teen_id === activeChildUid)
          .sort((a, b) => (b.created_at?.toMillis() ?? 0) - (a.created_at?.toMillis() ?? 0));
        setConsents(items);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'consents')
    );

    const unsubStats = subscribeToUserStats(activeChildUid, setUserStats);

    if (isViewingSelfDemo) {
      setLinkedSnapshot(null);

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
          setGoals(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<GoalDoc, 'id'>) })));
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
    }

    // Viewing a real OTP-verified linked child
    const unsubSnapshot = subscribeToLinkedStudentSnapshot(activeChildUid, (snap) => {
      setLinkedSnapshot(snap);
      if (!snap) {
        setAchievements([]);
        setLoading(false);
        return;
      }

      void Promise.all(
        snap.achievements_summary.map(async (summary) => {
          try {
            const achDoc = await getDoc(doc(db, 'achievements', summary.id));
            if (achDoc.exists()) {
              return { id: achDoc.id, ...(achDoc.data() as Omit<AchievementRecord, 'id'>) };
            }
          } catch {
            // Fall back to summary if individual doc unavailable
          }
          return {
            id: summary.id,
            owner_id: snap.owner_id,
            parent_id: snap.owner_id,
            session_id: summary.id,
            category: (summary.category as AchievementCategory) || 'Learning',
            title: summary.title,
            subject: summary.subject,
            concept_tags: summary.concept_tags,
            verification_level: summary.verification_level,
            quiz_score: summary.quiz_score,
            recovery_used: summary.recovery_used,
            cryptographic_hash: summary.cryptographic_hash,
            proof_artifact_svg: '',
            parent_note: summary.parent_note,
          } satisfies AchievementRecord;
        })
      ).then((hydrated) => {
        setAchievements(hydrated);
        setLoading(false);
      });
    });

    return () => {
      unsubSnapshot();
      unsubConsents();
      unsubStats();
    };
  }, [user, activeChildUid, isViewingSelfDemo]);

  const pendingParentLinks = outgoingRequests.filter(
    (r) => r.requester_role === 'parent' && r.status === 'pending'
  );

  const handleSendChildOtp = async (e: FormEvent) => {
    e.preventDefault();
    if (!childIdentifier.trim()) return;
    setSendingCode(true);
    setLinkError(null);
    setLinkNotice(null);
    try {
      const res = await sendStudentVerificationCode(getIdToken, childIdentifier);
      setLinkNotice({
        devCode: res.dev_preview_code,
        message:
          res.delivery_mode === 'email'
            ? `Sent a 6-digit verification code to ${res.student_name} (@${res.student_id_name}). Enter the code once shared or ask your child to confirm in Link Requests.`
            : `Sent a link request to @${res.student_id_name}'s Link Requests bell. Enter the 6-digit code below or let them confirm in-app.`,
      });
      setChildIdentifier('');
    } catch (err) {
      setLinkError(err instanceof Error ? err.message : 'Unable to send verification code.');
    } finally {
      setSendingCode(false);
    }
  };

  const handleVerifyChildCode = async (requestId: string) => {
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
      setLinkNotice({
        message: `Verified! You are now linked to ${res.student_name} (@${res.student_id_name}).`,
      });
      setSelectedChildUid(res.student_uid);
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setVerifyingId(null);
    }
  };

  const pendingMilestones = achievements.filter((a) => a.verification_level === 'demonstrated');
  const verifiedMilestones = achievements.filter((a) => a.verification_level === 'parent');

  const reportedCount = isViewingSelfDemo
    ? studyPosts.length + goals.length + circleProjects.filter((p) => !p.id.startsWith('seed_')).length
    : linkedSnapshot?.reported_count ?? 0;
  const conceptsCount = isViewingSelfDemo
    ? nodes.length
    : Math.max(linkedSnapshot?.concepts_count ?? 0, userStats.concepts_mastered_count);
  const goalsCount = isViewingSelfDemo ? goals.length : linkedSnapshot?.goals_count ?? 0;
  const safetyHoldsCount = isViewingSelfDemo
    ? safetyCases.length
    : linkedSnapshot?.safety_holds_count ?? 0;
  const demonstratedCount = pendingMilestones.length;
  const parentVerifiedCount = verifiedMilestones.length;
  const totalTierCount = Math.max(1, reportedCount + demonstratedCount + parentVerifiedCount);
  const recoveryWinsCount = isViewingSelfDemo
    ? Math.max(
        achievements.filter((a) => a.recovery_used).length,
        sessions.filter((s) => s.recovery_completed).length
      )
    : linkedSnapshot?.recovery_wins_count ?? userStats.bounce_back_recoveries;

  const displayedSafetyRows = isViewingSelfDemo
    ? safetyCases.map((sc) => ({
        id: sc.id,
        reasons: sc.flagged_reasons,
        action: sc.action_taken,
        target: sc.target_type,
      }))
    : (linkedSnapshot?.safety_summaries ?? []).map((sc, idx) => ({
        id: `snap_sc_${idx}`,
        reasons: sc.flagged_reasons,
        action: sc.action_taken,
        target: sc.target_type,
      }));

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

      const appliedNote = notesById[ach.id] || 'Great focus and clear understanding!';
      await approveAchievementByParent({
        achievementId: ach.id,
        parentNote: appliedNote,
        proofArtifactSvg: proofSvg,
        cryptographicHash: nextHash,
        achievement: ach,
      });

      if (isViewingLinkedChild) {
        setAchievements((prev) =>
          prev.map((item) =>
            item.id === ach.id
              ? {
                  ...item,
                  verification_level: 'parent',
                  parent_note: appliedNote,
                  proof_artifact_svg: proofSvg || item.proof_artifact_svg,
                  cryptographic_hash: nextHash,
                }
              : item
          )
        );
      }

      void notifyParentVerifiedStat({
        getIdToken,
        achievementId: ach.id,
        teenUid: activeChildUid || undefined,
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
      const teenDisplay = isViewingLinkedChild
        ? activeChildMeta?.student_name || linkedSnapshot?.full_name || 'your teen'
        : profile?.display_handle || 'Learner';
      const goalInputs = isViewingSelfDemo
        ? goals.slice(0, 4).map((g) => ({ title: g.title, category: g.category }))
        : (linkedSnapshot?.recent_goals ?? []).slice(0, 4);

      const resp = await fetch('/api/parent/conversation-starters', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          teen_handle: teenDisplay,
          milestones: achievements.slice(0, 6).map((a) => ({
            title: a.title,
            subject: a.subject,
            concept_tags: a.concept_tags,
            verification_level: a.verification_level,
            recovery_used: a.recovery_used,
          })),
          forked_goals: goalInputs,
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
    if (!user || !activeChildUid) return;
    setRecordingConsent(true);
    setPrivacyNotice(null);
    try {
      await appendConsentRecord({
        parentId: user.uid,
        teenId: activeChildUid,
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
      const jsonText = isViewingSelfDemo
        ? await exportTeenDataJson(user.uid)
        : JSON.stringify(
            {
              exported_at: new Date().toISOString(),
              compliance_notice: 'DPDP Act 2023 & COPPA 2025 Linked Student Snapshot Export',
              student_uid: activeChildUid,
              snapshot: linkedSnapshot,
              growth_stats: userStats,
              consent_audit_log: consents,
            },
            null,
            2
          );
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
      <ScrollProgressBar />
      {/* Link My Child (6-Digit OTP Student Linking) */}
      <ScrollReveal yOffset={18}>
      <LiquidGlassSurface as="section" variant="card" hoverTiltMax={1.5} className="p-6 sm:p-8">
        <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/70 dark:border-white/10 pb-4">
          <div>
            <p className="text-xs font-semibold text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
              <Link2 className="w-4 h-4" />
              <span>Verified Family Connection · 6-Digit Email OTP</span>
            </p>
            <h2 className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
              Link My Child
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              Enter your child’s registered email or <code className="font-mono">@id_name</code>. Student data remains locked until verified.
            </p>
          </div>

          {(realVerifiedChildren.length > 0 || hasDemoSelfLink) && (
            <div className="flex flex-wrap items-center gap-2">
              {realVerifiedChildren.map((child) => (
                <div key={child.id} className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setSelectedChildUid(child.teen_id)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-all ${
                      activeChildUid === child.teen_id
                        ? 'glass-pill-primary'
                        : 'glass-subcard text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {child.student_name || 'Student'} (@{child.student_id_name || 'linked'})
                  </button>
                  <button
                    type="button"
                    title="Unlink child"
                    onClick={() => void removeVerifiedParentLink(child.id)}
                    className="text-[10px] text-slate-400 hover:text-rose-500 px-1 cursor-pointer"
                  >
                    ×
                  </button>
                </div>
              ))}
              {hasDemoSelfLink && (
                <button
                  type="button"
                  onClick={() => user && setSelectedChildUid(user.uid)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-all ${
                    isViewingSelfDemo
                      ? 'bg-amber-500/20 text-amber-800 dark:text-amber-200 border border-amber-500/40'
                      : 'glass-subcard text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Local Demo Self-Preview
                </button>
              )}
            </div>
          )}
        </div>

        <form onSubmit={handleSendChildOtp} className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            required
            value={childIdentifier}
            onChange={(e) => setChildIdentifier(e.target.value)}
            placeholder="child@email.com or @aryan_builds"
            className="flex-1 px-4 py-2.5 rounded-xl glass-input text-sm"
          />
          <LiquidGlassSurface
            as="button"
            type="submit"
            variant="primary"
            magnetic
            disabled={sendingCode || !childIdentifier.trim()}
            className="px-5 py-2.5 text-xs cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            {sendingCode ? (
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

        {linkError && (
          <p className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-800 dark:text-rose-200">
            {linkError}
          </p>
        )}

        {linkNotice && (
          <div className="p-3.5 rounded-2xl bg-sky-500/12 border border-sky-500/35 space-y-1.5 text-xs text-[#0E6B76] dark:text-sky-200">
            <p className="font-medium">{linkNotice.message}</p>
            {linkNotice.devCode && (
              <p className="font-mono text-[11px] bg-white/60 dark:bg-black/30 px-3 py-1.5 rounded-lg inline-block">
                Dev-mode fallback preview (SMTP not configured): Code{' '}
                <strong className="text-slate-900 dark:text-white tracking-widest">
                  {linkNotice.devCode}
                </strong>
              </p>
            )}
          </div>
        )}

        {pendingParentLinks.length > 0 && (
          <div className="space-y-3 pt-2">
            <p className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-amber-500" />
              <span>Pending Child Verifications ({pendingParentLinks.length})</span>
            </p>
            {verifyError && (
              <p className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-800 dark:text-rose-200">
                {verifyError}
              </p>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {pendingParentLinks.map((req) => (
                <div key={req.id} className="glass-subcard rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-slate-900 dark:text-white">
                        {req.student_name}
                      </p>
                      <p className="font-mono text-xs text-[#0E6B76] dark:text-sky-300">
                        @{req.student_id_name}
                      </p>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                      Awaiting 6-Digit Code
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
                      onClick={() => void handleVerifyChildCode(req.id)}
                      className="px-4 py-2 text-xs cursor-pointer whitespace-nowrap disabled:opacity-50"
                    >
                      {verifyingId === req.id ? 'Verifying...' : 'Verify Code'}
                    </LiquidGlassSurface>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        </div>
      </LiquidGlassSurface>
      </ScrollReveal>

      {!activeChildUid ? (
        <ScrollReveal>
        <LiquidGlassSurface as="section" variant="card" hoverTiltMax={2} className="p-8 sm:p-12 text-center">
          <div className="space-y-3">
            <Lock className="w-9 h-9 text-amber-500 mx-auto" />
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              Student data stays private until verified
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-lg mx-auto leading-relaxed">
              Use <strong>Link My Child</strong> above to enter your child’s email or <code className="font-mono">@id_name</code>. Once verified with the 6-digit code (or confirmed in your child’s Link Requests bell), their Weekly Growth Digest, Heatmap, and Milestone Approval Inbox unlock here.
            </p>
          </div>
        </LiquidGlassSurface>
        </ScrollReveal>
      ) : (
        <>
          {/* Weekly Growth Digest + 3-Tier Visual Separation */}
          <ScrollReveal>
          <LiquidGlassSurface as="section" variant="card" hoverTiltMax={1.5} className="p-6 sm:p-8">
            <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/70 dark:border-white/10 pb-4">
              <div>
                <p className="text-xs font-semibold text-[#0E6B76] dark:text-sky-400">
                  Parent Trust Hub ·{' '}
                  {isViewingLinkedChild
                    ? `${activeChildMeta?.student_name || linkedSnapshot?.full_name || 'Student'} (@${activeChildMeta?.student_id_name || linkedSnapshot?.id_name || 'verified'})`
                    : 'Local Demo Preview'}
                </p>
                <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
                  Calm Momentum Snapshot (Not a Spy Tool)
                </h1>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>DPDP &amp; COPPA Verified Link Active</span>
              </span>
            </div>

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
                  {conceptsCount}
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">Stars in Constellation</p>
              </div>
              <div className="p-4 rounded-2xl glass-subcard">
                <p className="text-xs text-slate-500 dark:text-slate-400">Forked Projects</p>
                <p className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                  {goalsCount}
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
                  {safetyHoldsCount}
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">PII / kindness protections</p>
              </div>
            </div>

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
            </div>
          </LiquidGlassSurface>
          </ScrollReveal>

          {/* Dinner-Table Conversation Starters */}
          <ScrollReveal>
          <LiquidGlassSurface as="section" variant="card" hoverTiltMax={1.5} className="p-6 sm:p-8">
            <div className="space-y-5">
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

              <LiquidGlassSurface
                as="button"
                variant="secondary"
                magnetic
                disabled={loadingStarters}
                onClick={() => void handleGenerateStarters()}
                className="px-4 py-2.5 text-xs cursor-pointer whitespace-nowrap shrink-0"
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
              </LiquidGlassSurface>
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
            </div>
          </LiquidGlassSurface>
          </ScrollReveal>

          {crestNotice && (
            <div className="p-4 rounded-2xl bg-amber-500/15 border border-amber-500/35 text-xs text-amber-900 dark:text-amber-200">
              {crestNotice}
            </div>
          )}

          {/* Selective Verification Inbox */}
          <ScrollReveal>
          <LiquidGlassSurface as="section" variant="card" hoverTiltMax={1.5} className="p-6 sm:p-8">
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
                  When your student completes a Study Proof quiz or 90s Oral Defense, new Demonstrated milestones appear here for 1-click confirmation.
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
          </LiquidGlassSurface>
          </ScrollReveal>

          {/* Verified Milestones & Safety Transparency */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ScrollReveal className="h-full">
            <LiquidGlassSurface as="section" variant="card" hoverTiltMax={2} className="p-6 h-full">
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
            </LiquidGlassSurface>
            </ScrollReveal>

            <ScrollReveal delay={0.08} className="h-full">
            <LiquidGlassSurface as="section" variant="card" hoverTiltMax={2} className="p-6 h-full">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white pb-3 border-b border-slate-200/70 dark:border-white/10">
                Safety Shield Transparency Log
              </h2>
              {displayedSafetyRows.length === 0 ? (
                <p className="py-6 text-xs text-slate-500 dark:text-slate-400">
                  No privacy or safety holds triggered. Personal contact details, school names, and unkind language are blocked automatically before saving.
                </p>
              ) : (
                <div className="mt-3 divide-y divide-slate-200/70 dark:divide-white/10">
                  {displayedSafetyRows.map((sc) => (
                    <div key={sc.id} className="py-3.5 flex items-start gap-3">
                      <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                      <div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-white">
                          {sc.reasons.join(' · ')}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          Action: {sc.action.replace('_', ' ')} · Target: {sc.target.replace('_', ' ')}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </LiquidGlassSurface>
            </ScrollReveal>
          </div>

          {/* DPDP Act 2023 & COPPA 2025 Privacy & Data Controls */}
          <ScrollReveal>
          <LiquidGlassSurface as="section" variant="card" hoverTiltMax={1.5} className="p-6 sm:p-8">
            <div className="space-y-6">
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

                {isViewingSelfDemo && (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteOpen((v) => !v)}
                    className="px-4 py-2 rounded-full border border-rose-400/40 bg-rose-500/12 hover:bg-rose-500/20 text-xs font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Account &amp; Study Data</span>
                  </button>
                )}
              </div>
            </div>

            {privacyNotice && (
              <div className="p-3.5 rounded-2xl bg-emerald-500/12 border border-emerald-500/35 text-xs text-emerald-900 dark:text-emerald-200">
                {privacyNotice}
              </div>
            )}

            {confirmDeleteOpen && isViewingSelfDemo && (
              <div className="p-4 rounded-2xl bg-rose-500/12 border border-rose-500/35 space-y-3">
                <p className="text-xs font-bold text-rose-900 dark:text-rose-200">
                  Confirm Permanent Erasure (DPDP Right to Erasure)
                </p>
                <p className="text-xs text-rose-800 dark:text-rose-200/90 leading-relaxed">
                  This removes your profile, study sessions, forked paths, Knowledge Constellation nodes, achievements, and public Growth Passport verification hashes from Firestore, then signs out.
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
                    Verified family consent active. Click “Grant Study Proof + Circles” to append a timestamped consent record.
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
            </div>
          </LiquidGlassSurface>
          </ScrollReveal>
        </>
      )}
    </div>
  );
}
