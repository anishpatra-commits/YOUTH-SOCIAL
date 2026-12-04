import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  HeartHandshake,
  ImagePlus,
  Loader2,
  Lock,
  Play,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { logSafetyCase } from '../lib/studyStorage';
import type { GoalDoc } from '../lib/sprint2Storage';
import {
  COOP_PING_TYPES,
  COOP_STATUS_TAGS,
  createModeratedCircleProject,
  ensureCirclesAndSamplesSeeded,
  incrementCircleProjectRipple,
  joinCoopFocusRoom,
  leaveCoopFocusRoom,
  PRIVATE_CIRCLES,
  restartCoopFocusTimer,
  sendCoopEncouragementPing,
  updateCoopStatusTag,
  type CircleAgeBand,
  type CircleProjectDoc,
  type CoopPingType,
  type CoopRoomDoc,
  type CoopStatusTag,
} from '../lib/sprint3Storage';
import {
  notifyCoopSprintComplete,
  subscribeToCircleMomentum,
  syncPortfolioStats,
  type CircleMomentumDoc,
} from '../lib/statsStorage';
import { LiquidGlassSurface } from './LiquidGlassSurface';

interface ModerateResponse {
  decision: 'approved' | 'held' | 'blocked_pii' | 'crisis_escalation';
  moderation_state: 'approved' | 'held' | 'blocked' | 'crisis_suppressed';
  action_taken: 'approved' | 'blocked_pii' | 'held_bullying' | 'held_safety' | 'crisis_escalation';
  user_guidance: string;
  helpline_resources: Array<{ name: string; contact: string; note: string }>;
  flagged_reasons: string[];
  max_risk_score: number;
  confidence: number;
  effort_tier: number;
  exif_bytes_stripped: number;
}

const PRESET_FOCUS_GOALS = [
  'Deep Focus Sprint',
  'STEM Problem Set',
  'Prototype Iteration',
  'Study Proof Prep',
  'Active Recall Notes',
];

function formatCountdown(msRemaining: number): string {
  const totalSec = Math.max(0, Math.floor(msRemaining / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function CirclesView() {
  const { user, profile, setAgeBand, getIdToken } = useAuth();
  const activeBand: CircleAgeBand =
    profile?.age_band === '16-17' ? '16-17' : '14-15';

  const bandCircles = useMemo(
    () => PRIVATE_CIRCLES.filter((c) => c.age_band === activeBand),
    [activeBand]
  );

  const [selectedCircleId, setSelectedCircleId] = useState<string>(bandCircles[0].circle_id);
  const [projects, setProjects] = useState<CircleProjectDoc[]>([]);
  const [myGoals, setMyGoals] = useState<GoalDoc[]>([]);
  const [coopRoom, setCoopRoom] = useState<CoopRoomDoc | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [loadingProjects, setLoadingProjects] = useState(true);

  const [selectedGoalTitle, setSelectedGoalTitle] = useState<string>(PRESET_FOCUS_GOALS[0]);
  const [selectedStatusTag, setSelectedStatusTag] = useState<CoopStatusTag>('Deep Work');
  const [coopBusy, setCoopBusy] = useState(false);
  const [coopError, setCoopError] = useState<string | null>(null);
  const [pingNotice, setPingNotice] = useState<string | null>(null);

  const [composerOpen, setComposerOpen] = useState(false);
  const [projTitle, setProjTitle] = useState('');
  const [projCategory, setProjCategory] = useState('Physics & Engineering');
  const [projCaption, setProjCaption] = useState('');
  const [projStep1, setProjStep1] = useState('Document initial hypothesis');
  const [projStep2, setProjStep2] = useState('Build and test prototype');
  const [imageBase64, setImageBase64] = useState('');
  const [imageMimeType, setImageMimeType] = useState('');
  const [imageName, setImageName] = useState('');
  const [submittingPost, setSubmittingPost] = useState(false);
  const [postResult, setPostResult] = useState<ModerateResponse | null>(null);
  const [postError, setPostError] = useState<string | null>(null);
  const [rippledIds, setRippledIds] = useState<Set<string>>(new Set());
  const [circleMomentum, setCircleMomentum] = useState<CircleMomentumDoc | null>(null);
  const [sprintVerifiedBanner, setSprintVerifiedBanner] = useState<string | null>(null);

  const verifiedSprintKeyRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!bandCircles.some((c) => c.circle_id === selectedCircleId)) {
      setSelectedCircleId(bandCircles[0].circle_id);
    }
  }, [bandCircles, selectedCircleId]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!user) return;
    void ensureCirclesAndSamplesSeeded(user.uid);

    const unsubProjects = onSnapshot(
      query(collection(db, 'projects'), where('moderation_state', '==', 'approved')),
      (snap) => {
        const items = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<CircleProjectDoc, 'id'>) }))
          .sort((a, b) => (b.created_at?.toMillis() ?? 0) - (a.created_at?.toMillis() ?? 0));
        setProjects(items);
        setLoadingProjects(false);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'projects')
    );

    const unsubGoals = onSnapshot(
      query(collection(db, 'goals'), where('owner_id', '==', user.uid)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<GoalDoc, 'id'>),
        }));
        setMyGoals(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'goals')
    );

    return () => {
      unsubProjects();
      unsubGoals();
    };
  }, [user]);

  const [myOwnProjects, setMyOwnProjects] = useState<CircleProjectDoc[]>([]);
  useEffect(() => {
    if (!user) return;
    const unsubOwn = onSnapshot(
      query(collection(db, 'projects'), where('owner_id', '==', user.uid)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<CircleProjectDoc, 'id'>) }))
          .filter((p) => p.moderation_state === 'held' || p.moderation_state === 'rejected');
        setMyOwnProjects(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'projects')
    );
    return () => unsubOwn();
  }, [user]);

  useEffect(() => {
    if (!user || !selectedCircleId) return;
    const roomRef = doc(db, 'coop_rooms', selectedCircleId);
    const unsubRoom = onSnapshot(
      roomRef,
      (snap) => {
        if (snap.exists()) {
          setCoopRoom({ id: snap.id, ...(snap.data() as Omit<CoopRoomDoc, 'id'>) });
        } else {
          setCoopRoom(null);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `coop_rooms/${selectedCircleId}`)
    );
    const unsubMomentum = subscribeToCircleMomentum(selectedCircleId, setCircleMomentum);
    return () => {
      unsubRoom();
      unsubMomentum();
    };
  }, [user, selectedCircleId]);

  const activeCircle =
    bandCircles.find((c) => c.circle_id === selectedCircleId) ?? bandCircles[0];

  const circleFeedProjects = useMemo(
    () =>
      projects.filter(
        (p) => p.circle_id === activeCircle.circle_id && p.age_band === activeBand
      ),
    [projects, activeCircle.circle_id, activeBand]
  );

  const myHeldInCircle = useMemo(
    () =>
      myOwnProjects.filter(
        (p) => p.circle_id === activeCircle.circle_id && p.moderation_state === 'held'
      ),
    [myOwnProjects, activeCircle.circle_id]
  );

  const goalOptions = useMemo(() => {
    const custom = myGoals.map((g) => g.title).filter(Boolean);
    return Array.from(new Set([...custom, ...PRESET_FOCUS_GOALS]));
  }, [myGoals]);

  const participants = coopRoom?.active_participants ?? [];
  const amInRoom = Boolean(user && participants.some((p) => p.uid === user.uid));
  const timerRemainingMs = coopRoom?.timer_end
    ? Math.max(0, coopRoom.timer_end.toMillis() - nowMs)
    : 25 * 60 * 1000;

  useEffect(() => {
    if (!user || !amInRoom || !coopRoom?.timer_end) return;
    const timerEndMs = coopRoom.timer_end.toMillis();
    if (nowMs < timerEndMs) return;

    const sprintKey = `${coopRoom.room_id}_${timerEndMs}`;
    if (verifiedSprintKeyRef.current === sprintKey) return;
    verifiedSprintKeyRef.current = sprintKey;

    void notifyCoopSprintComplete({
      getIdToken,
      roomId: coopRoom.room_id,
      circleId: coopRoom.circle_id,
    }).then((res) => {
      if (res?.counted) {
        setSprintVerifiedBanner(
          '25-minute Co-Op Sprint verified! Your Proof Streak and Circle Momentum increased.'
        );
      }
    });
  }, [user, amInRoom, coopRoom, nowMs, getIdToken]);

  const handleJoinRoom = async () => {
    if (!user) return;
    setCoopBusy(true);
    setCoopError(null);
    try {
      await joinCoopFocusRoom({
        roomId: activeCircle.circle_id,
        circleId: activeCircle.circle_id,
        ageBand: activeBand,
        uid: user.uid,
        handle: profile?.display_handle || 'Learner',
        statusTag: selectedStatusTag,
        currentGoalTitle: selectedGoalTitle,
      });
    } catch (err) {
      setCoopError(err instanceof Error ? err.message : 'Unable to join Co-Op Focus Room.');
    } finally {
      setCoopBusy(false);
    }
  };

  const handleStatusPillClick = async (tag: CoopStatusTag) => {
    setSelectedStatusTag(tag);
    if (!user || !amInRoom) return;
    setCoopError(null);
    try {
      await updateCoopStatusTag({
        roomId: activeCircle.circle_id,
        uid: user.uid,
        statusTag: tag,
        currentGoalTitle: selectedGoalTitle,
      });
    } catch (err) {
      setCoopError(err instanceof Error ? err.message : 'Unable to update status.');
    }
  };

  const handleSendPing = async (pingType: CoopPingType) => {
    if (!user || !amInRoom) return;
    setCoopError(null);
    try {
      await sendCoopEncouragementPing({
        roomId: activeCircle.circle_id,
        uid: user.uid,
        handle: profile?.display_handle || 'Learner',
        pingType,
      });
      setPingNotice(`Sent "${pingType}" to your Co-Op circle.`);
      window.setTimeout(() => setPingNotice(null), 2500);
    } catch (err) {
      setCoopError(err instanceof Error ? err.message : 'Unable to send encouragement ping.');
    }
  };

  const handleLeaveRoom = async () => {
    if (!user) return;
    setCoopBusy(true);
    try {
      await leaveCoopFocusRoom({ roomId: activeCircle.circle_id, uid: user.uid });
    } finally {
      setCoopBusy(false);
    }
  };

  const handleRestartTimer = async () => {
    if (!amInRoom) return;
    await restartCoopFocusTimer(activeCircle.circle_id);
  };

  const handleImagePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setPostError('Please upload a JPG, PNG, or WebP photo.');
      return;
    }
    if (file.size > 4_500_000) {
      setPostError('Photo must be under 4.5 MB.');
      return;
    }
    setPostError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const rawBase64 = result.split(',')[1] ?? '';
      setImageBase64(rawBase64);
      setImageMimeType(file.type);
      setImageName(file.name);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitCircleProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setPostError(null);
    setPostResult(null);

    if (projTitle.trim().length < 3 || projCaption.trim().length < 10) {
      setPostError('Please enter a project title and at least 10 characters describing what you built or tested.');
      return;
    }

    setSubmittingPost(true);
    try {
      const token = await getIdToken();
      const forkableSteps = [projStep1.trim(), projStep2.trim()].filter(Boolean);
      const resp = await fetch('/api/circles/moderate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: projTitle.trim(),
          category: projCategory,
          caption: projCaption.trim(),
          forkable_steps: forkableSteps,
          imageBase64: imageBase64 || undefined,
          imageMimeType: imageMimeType || undefined,
        }),
      });

      const data = (await resp.json()) as ModerateResponse & { error?: string };
      if (!resp.ok) {
        setPostError(data.error || 'Moderation check failed.');
        return;
      }

      setPostResult(data);
      const projectId = `proj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

      if (data.decision === 'crisis_escalation') {
        await logSafetyCase({
          caseId: `sc_${Date.now()}`,
          uid: user.uid,
          target_type: 'circle_project',
          excerpt: `${projTitle.trim()} — ${projCaption.trim()}`.slice(0, 280),
          action_taken: 'crisis_escalation',
          flagged_reasons: data.flagged_reasons,
          max_risk_score: data.max_risk_score,
          confidence: data.confidence,
          review_status: 'resolved_blocked',
        });
        return;
      }

      if (data.decision === 'blocked_pii') {
        await logSafetyCase({
          caseId: `sc_${Date.now()}`,
          uid: user.uid,
          target_type: 'circle_project',
          excerpt: `${projTitle.trim()} — ${projCaption.trim()}`.slice(0, 280),
          action_taken: 'blocked_pii',
          flagged_reasons: data.flagged_reasons,
          max_risk_score: data.max_risk_score,
          confidence: data.confidence,
          review_status: 'resolved_blocked',
        });
        return;
      }

      if (data.decision === 'held') {
        await createModeratedCircleProject({
          projectId,
          uid: user.uid,
          circleId: activeCircle.circle_id,
          ageBand: activeBand,
          authorHandle: profile?.display_handle || 'Learner',
          title: projTitle.trim(),
          category: projCategory,
          caption: projCaption.trim(),
          forkableSteps,
          hasVerifiedImage: Boolean(imageBase64),
          exifBytesStripped: data.exif_bytes_stripped,
          effortTier: data.effort_tier,
          moderationState: 'held',
        });
        await logSafetyCase({
          caseId: `sc_${Date.now()}`,
          uid: user.uid,
          target_type: 'circle_project',
          project_id: projectId,
          excerpt: `${projTitle.trim()} — ${projCaption.trim()}`.slice(0, 280),
          action_taken: data.action_taken === 'held_bullying' ? 'held_bullying' : 'held_safety',
          flagged_reasons: data.flagged_reasons,
          max_risk_score: data.max_risk_score,
          confidence: data.confidence,
          review_status: 'pending',
        });
        setProjTitle('');
        setProjCaption('');
        setImageBase64('');
        setImageMimeType('');
        setImageName('');
        return;
      }

      await createModeratedCircleProject({
        projectId,
        uid: user.uid,
        circleId: activeCircle.circle_id,
        ageBand: activeBand,
        authorHandle: profile?.display_handle || 'Learner',
        title: projTitle.trim(),
        category: projCategory,
        caption: projCaption.trim(),
        forkableSteps,
        hasVerifiedImage: Boolean(imageBase64),
        exifBytesStripped: data.exif_bytes_stripped,
        effortTier: data.effort_tier,
        moderationState: 'approved',
      });
      void syncPortfolioStats(getIdToken);

      setProjTitle('');
      setProjCaption('');
      setImageBase64('');
      setImageMimeType('');
      setImageName('');
    } catch (err) {
      setPostError(err instanceof Error ? err.message : 'Unable to submit project update.');
    } finally {
      setSubmittingPost(false);
    }
  };

  const handleRipple = async (projectId: string) => {
    if (rippledIds.has(projectId)) return;
    setRippledIds((prev) => new Set(prev).add(projectId));
    await incrementCircleProjectRipple(projectId);
    void syncPortfolioStats(getIdToken);
  };

  return (
    <div className="space-y-8">
      {/* Header + Age-Band Separation Control */}
      <LiquidGlassSurface variant="card" hoverTiltMax={1.5} className="p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#0E6B76] dark:text-cyan-300">
              <Lock className="w-3.5 h-3.5" />
              <span>Private Age-Banded Circles · Zero Open DMs</span>
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              Circles &amp; Zero-DM Co-Op Focus Rooms
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Age cohorts are strictly separated (14–15 vs 16–17). Every project update strips EXIF/GPS metadata and passes Gemini Decisions pre-moderation before publishing.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-3 shrink-0">
            <div
              role="group"
              aria-label="Age Band Cohort Switcher"
              className="flex items-center p-1 liquid-glass-sub rounded-full"
            >
              {(['14-15', '16-17'] as CircleAgeBand[]).map((band) => (
                <button
                  key={band}
                  type="button"
                  onClick={() => void setAgeBand(band)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    activeBand === band
                      ? 'bg-white dark:bg-cyan-500/20 text-[#0E6B76] dark:text-cyan-200 shadow-sm border border-slate-200/80 dark:border-cyan-400/35'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white border border-transparent'
                  }`}
                >
                  Ages {band}
                </button>
              ))}
            </div>

            <LiquidGlassSurface
              as="button"
              variant="primary"
              magnetic
              onClick={() => {
                setComposerOpen((o) => !o);
                setPostResult(null);
                setPostError(null);
              }}
              className="px-4 py-2.5 text-xs cursor-pointer whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{composerOpen ? 'Close Update Composer' : 'Post Project Update'}</span>
            </LiquidGlassSurface>
          </div>
        </div>
      </LiquidGlassSurface>

      {/* Private Circle Selector for Active Age Band */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {bandCircles.map((circle) => {
          const isSelected = circle.circle_id === activeCircle.circle_id;
          return (
            <LiquidGlassSurface
              key={circle.circle_id}
              as="button"
              variant="card"
              pressable
              hoverTiltMax={4}
              pressTiltMax={8}
              onClick={() => setSelectedCircleId(circle.circle_id)}
              className={`p-5 text-left cursor-pointer ${
                isSelected ? 'ring-1 ring-cyan-400/45 bg-cyan-500/[0.08]' : ''
              }`}
            >
              <div className="w-full text-left space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#0E6B76] dark:text-cyan-300">
                    Private Circle · Ages {circle.age_band}
                  </span>
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {isSelected ? 'Active Circle' : 'Switch'}
                  </span>
                </div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">{circle.name}</h2>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{circle.description}</p>
              </div>
            </LiquidGlassSurface>
          );
        })}
      </div>

      {/* Shared Circle Momentum (Single Collective Bar — Zero Individual Rankings) */}
      <LiquidGlassSurface as="section" variant="card" hoverTiltMax={1.5} className="px-6 py-4">
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-100">
              <Sparkles className="w-4 h-4 text-cyan-400" />
              <span>Shared Circle Momentum · {activeCircle.name}</span>
            </div>
            <span className="font-mono text-slate-600 dark:text-slate-300 tabular-nums">
              {circleMomentum?.weekly_verified_proofs ?? 0} / {circleMomentum?.weekly_goal ?? 25} verified proofs this week
            </span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-slate-200/80 dark:bg-white/10 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#0E6B76] via-[#06B6D4] to-emerald-400 transition-all duration-500"
              style={{
                width: `${Math.min(
                  100,
                  Math.round(
                    ((circleMomentum?.weekly_verified_proofs ?? 0) /
                      Math.max(1, circleMomentum?.weekly_goal ?? 25)) *
                      100
                  )
                )}%`,
              }}
            />
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Collective team momentum only—no individual member rankings or comparison leaderboards.
          </p>
        </div>
      </LiquidGlassSurface>

      {/* Pre-Moderated Project Update Composer */}
      {composerOpen && (
        <LiquidGlassSurface as="section" variant="card" hoverTiltMax={1.5} className="p-6">
          <div className="space-y-5">
          <div className="flex items-start justify-between gap-4 border-b border-slate-200/70 dark:border-white/10 pb-4">
            <div>
              <p className="text-xs font-semibold text-[#0E6B76] dark:text-sky-400 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4" />
                <span>Pre-Publication Safety Shield &amp; EXIF/GPS Stripper</span>
              </p>
              <h2 className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
                Share a process update to {activeCircle.name}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setComposerOpen(false)}
              aria-label="Close composer"
              className="p-2 rounded-full glass-subcard text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSubmitCircleProject} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="circle-proj-title" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                  Project Milestone Title
                </label>
                <input
                  id="circle-proj-title"
                  type="text"
                  maxLength={140}
                  value={projTitle}
                  onChange={(e) => setProjTitle(e.target.value)}
                  placeholder="e.g., Bridge Truss Load Test #2"
                  className="w-full px-3.5 py-2.5 rounded-xl glass-input text-sm"
                />
              </div>
              <div>
                <label htmlFor="circle-proj-cat" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                  Subject / Track
                </label>
                <select
                  id="circle-proj-cat"
                  value={projCategory}
                  onChange={(e) => setProjCategory(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl glass-input text-sm dark:bg-slate-900/90"
                >
                  <option value="Physics & Engineering" className="bg-white dark:bg-slate-900">Physics &amp; Engineering</option>
                  <option value="Biology & Ecology" className="bg-white dark:bg-slate-900">Biology &amp; Ecology</option>
                  <option value="Computer Science" className="bg-white dark:bg-slate-900">Computer Science</option>
                  <option value="Mathematics & Logic" className="bg-white dark:bg-slate-900">Mathematics &amp; Logic</option>
                  <option value="Literature & Craft" className="bg-white dark:bg-slate-900">Literature &amp; Craft</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="circle-proj-caption" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                What did you test, build, or discover? (Avoid phone numbers, addresses, or school names)
              </label>
              <textarea
                id="circle-proj-caption"
                rows={3}
                maxLength={1200}
                value={projCaption}
                onChange={(e) => setProjCaption(e.target.value)}
                placeholder="Describe your process, what broke, and what you adjusted..."
                className="w-full px-3.5 py-2.5 rounded-xl glass-input text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="circle-step-1" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Forkable Step 1
                </label>
                <input
                  id="circle-step-1"
                  type="text"
                  maxLength={100}
                  value={projStep1}
                  onChange={(e) => setProjStep1(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl glass-input text-xs"
                />
              </div>
              <div>
                <label htmlFor="circle-step-2" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Forkable Step 2
                </label>
                <input
                  id="circle-step-2"
                  type="text"
                  maxLength={100}
                  value={projStep2}
                  onChange={(e) => setProjStep2(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl glass-input text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
              <div className="flex items-center gap-3">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleImagePick}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-4 py-2 glass-pill-secondary text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <ImagePlus className="w-4 h-4 text-[#0E6B76] dark:text-sky-400" />
                  <span>{imageName ? `Photo attached: ${imageName}` : 'Attach Photo (EXIF/GPS stripped)'}</span>
                </button>
                {imageName && (
                  <button
                    type="button"
                    onClick={() => {
                      setImageBase64('');
                      setImageMimeType('');
                      setImageName('');
                    }}
                    className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                  >
                    Remove
                  </button>
                )}
              </div>

              <button
                type="submit"
                disabled={submittingPost}
                className="px-5 py-2.5 glass-pill-primary text-xs flex items-center gap-2 cursor-pointer"
              >
                {submittingPost ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Running Safety Shield...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>Verify &amp; Post to Circle</span>
                  </>
                )}
              </button>
            </div>
          </form>

          {postError && (
            <div className="p-4 rounded-2xl bg-rose-500/12 border border-rose-500/35 text-xs text-rose-800 dark:text-rose-200">
              {postError}
            </div>
          )}

          {postResult && (
            <div
              className={`p-4 rounded-2xl border space-y-3 ${
                postResult.decision === 'approved'
                  ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-950 dark:text-emerald-100'
                  : postResult.decision === 'held'
                  ? 'bg-amber-500/15 border-amber-500/35 text-amber-950 dark:text-amber-100'
                  : 'bg-rose-500/12 border-rose-500/35 text-rose-950 dark:text-rose-100'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {postResult.decision === 'approved' ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                ) : postResult.decision === 'held' ? (
                  <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                ) : (
                  <ShieldAlert className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                )}
                <div className="space-y-1 text-xs">
                  <p className="font-bold text-sm">
                    {postResult.decision === 'approved'
                      ? 'Published to Private Circle'
                      : postResult.decision === 'held'
                      ? 'Held for Admin Safety Queue Review'
                      : postResult.decision === 'blocked_pii'
                      ? 'Privacy Hold: Personal / School Info Detected'
                      : 'Support & Helpline Resources'}
                  </p>
                  <p className="leading-relaxed">{postResult.user_guidance}</p>
                  {postResult.exif_bytes_stripped > 0 && (
                    <p className="font-mono text-[11px]">
                      Stripped {postResult.exif_bytes_stripped} bytes of EXIF/GPS metadata server-side.
                    </p>
                  )}
                </div>
              </div>

              {postResult.helpline_resources.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                  {postResult.helpline_resources.map((res) => (
                    <div key={res.name} className="p-3 rounded-xl glass-subcard text-xs">
                      <p className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <HeartHandshake className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                        <span>{res.name}</span>
                      </p>
                      <p className="font-mono font-semibold text-rose-700 dark:text-rose-300 mt-1">{res.contact}</p>
                      <p className="text-slate-600 dark:text-slate-300 mt-0.5">{res.note}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          </div>
        </LiquidGlassSurface>
      )}

      {/* Main Split: Left = 25-Min Zero-DM Co-Op Focus Room, Right = Moderated Circle Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Zero-DM Co-Op Focus Room (Midnight Observatory Chamber) */}
        <section className="lg:col-span-5 bg-[#060914]/92 backdrop-blur-2xl text-slate-100 border border-slate-800 dark:border-white/15 rounded-[28px] p-6 space-y-5 shadow-[0_24px_60px_rgba(2,6,23,0.5),inset_0_1px_0_rgba(255,255,255,0.2)]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-sky-400 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" />
                <span>Zero-DM Co-Op Focus Room · Max 4 Teens</span>
              </p>
              <h2 className="mt-1 text-lg font-bold text-white">
                Silent 25-Minute Sprint
              </h2>
            </div>
            <div className="px-3.5 py-1.5 rounded-full bg-white/[0.08] border border-sky-400/30 font-mono text-base font-bold text-sky-300 tabular-nums flex items-center gap-1.5 shadow-[0_0_20px_rgba(14,165,233,0.2)]">
              <Clock className="w-4 h-4 text-sky-400" />
              <span>{formatCountdown(timerRemainingMs)}</span>
            </div>
          </div>

          <p className="text-xs text-slate-300 leading-relaxed">
            No text chat box exists here—only live structured focus tags and 1-tap encouragement pings to keep distractions at zero.
          </p>

          {/* Goal & Status Selector */}
          <div className="space-y-3 bg-white/[0.04] border border-white/10 rounded-2xl p-4">
            <div>
              <label htmlFor="coop-goal-select" className="block text-[11px] font-medium text-slate-300 mb-1">
                Your Current Sprint Goal
              </label>
              <select
                id="coop-goal-select"
                value={selectedGoalTitle}
                onChange={(e) => setSelectedGoalTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/15 text-xs text-white focus:outline-none focus:border-sky-400"
              >
                {goalOptions.map((g) => (
                  <option key={g} value={g} className="bg-slate-900 text-white">
                    {g}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <p className="text-[11px] font-medium text-slate-300 mb-1.5">
                Structured Status Pill
              </p>
              <div className="flex flex-wrap gap-1.5">
                {COOP_STATUS_TAGS.map((tag) => {
                  const active = selectedStatusTag === tag;
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => void handleStatusPillClick(tag)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all cursor-pointer ${
                        active
                          ? 'bg-sky-400 text-slate-950 shadow-[0_0_14px_rgba(56,189,248,0.45)]'
                          : 'bg-white/[0.08] text-slate-300 hover:bg-white/[0.15] border border-white/10'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {!amInRoom ? (
                <button
                  type="button"
                  disabled={coopBusy}
                  onClick={() => void handleJoinRoom()}
                  className="flex-1 py-2.5 px-4 glass-pill-primary text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{coopBusy ? 'Joining...' : `Join Co-Op Sprint (${participants.length}/4)`}</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => void handleRestartTimer()}
                    className="px-3.5 py-2 rounded-full bg-white/[0.1] hover:bg-white/[0.16] border border-white/15 text-xs font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset 25m</span>
                  </button>
                  <button
                    type="button"
                    disabled={coopBusy}
                    onClick={() => void handleLeaveRoom()}
                    className="px-3.5 py-2 rounded-full border border-white/15 hover:bg-white/[0.1] text-xs font-medium text-slate-300 cursor-pointer"
                  >
                    Leave Room
                  </button>
                </>
              )}
            </div>
          </div>

          {coopError && (
            <p className="text-xs text-rose-300 bg-rose-950/60 border border-rose-500/35 rounded-xl p-3">
              {coopError}
            </p>
          )}

          {sprintVerifiedBanner && (
            <p className="text-xs text-emerald-200 bg-emerald-950/60 border border-emerald-500/40 rounded-xl p-3 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{sprintVerifiedBanner}</span>
            </p>
          )}

          {/* Active Seats (max 4) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Live Co-Op Seats</span>
              <span className="font-mono tabular-nums">{participants.length} / 4 active</span>
            </div>

            {participants.length === 0 ? (
              <div className="p-4 rounded-2xl border border-dashed border-white/15 text-center text-xs text-slate-400">
                Room is quiet and ready. Join to start a 25-minute silent sprint.
              </div>
            ) : (
              <div className="space-y-2">
                {participants.map((p) => (
                  <div
                    key={p.uid}
                    className="p-3 rounded-2xl bg-white/[0.05] border border-white/10 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">
                        {p.handle} {user && p.uid === user.uid ? '(You)' : ''}
                      </p>
                      <p className="text-[11px] text-slate-400 truncate">{p.current_goal_title}</p>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-sky-500/20 border border-sky-400/35 text-[11px] font-semibold text-sky-300 shrink-0">
                      {p.status_tag}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 1-Tap Structured Encouragement Pings */}
          <div className="pt-3 border-t border-white/10 space-y-2.5">
            <p className="text-[11px] font-medium text-slate-300">
              1-Tap Encouragement Pings (No Custom Text)
            </p>
            <div className="flex flex-wrap gap-2">
              {COOP_PING_TYPES.map((pingType) => (
                <button
                  key={pingType}
                  type="button"
                  disabled={!amInRoom}
                  onClick={() => void handleSendPing(pingType)}
                  className="px-3 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] disabled:opacity-45 text-xs font-medium text-emerald-300 border border-white/15 flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{pingType}</span>
                </button>
              ))}
            </div>

            {pingNotice && <p className="text-[11px] text-emerald-300">{pingNotice}</p>}

            {(coopRoom?.recent_pings ?? []).length > 0 && (
              <div className="space-y-1 pt-1">
                {(coopRoom?.recent_pings ?? []).slice(0, 4).map((ping) => (
                  <p key={ping.id} className="text-[11px] text-slate-400">
                    <strong className="text-slate-200">{ping.from_handle}</strong> sent{' '}
                    <span className="text-emerald-300">“{ping.ping_type}”</span>
                  </p>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Moderated Private Circle Feed */}
        <section className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              {activeCircle.name} Feed
            </h2>
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
              Moderated · Age Band {activeBand}
            </span>
          </div>

          {myHeldInCircle.length > 0 && (
            <div className="p-4 rounded-2xl bg-amber-500/15 border border-amber-500/35 text-xs text-amber-900 dark:text-amber-200 space-y-1">
              <p className="font-bold">
                {myHeldInCircle.length} update{myHeldInCircle.length === 1 ? '' : 's'} awaiting Admin Safety Queue review
              </p>
              <p>
                Held updates remain hidden from peers until cleared in the Admin Safety view.
              </p>
            </div>
          )}

          {loadingProjects ? (
            <div className="glass-panel rounded-3xl p-8 text-sm text-slate-500 dark:text-slate-400">
              Loading private circle updates...
            </div>
          ) : circleFeedProjects.length === 0 ? (
            <div className="glass-panel rounded-3xl p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                No updates in this circle yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Share a study experiment or prototype update above.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {circleFeedProjects.map((proj) => (
                <LiquidGlassSurface
                  key={proj.id}
                  as="article"
                  variant="card"
                  pressable
                  hoverTiltMax={3.5}
                  pressTiltMax={6}
                  className="p-6"
                >
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-[#0E6B76] dark:text-cyan-400">{proj.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>by {proj.author_handle}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">Effort Tier {proj.effort_tier}/3</span>
                      </div>
                      {proj.has_verified_image && (
                        <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                          Photo verified · {proj.exif_bytes_stripped}B EXIF stripped
                        </span>
                      )}
                    </div>

                    <h3 className="text-lg font-bold text-slate-900 dark:text-white">{proj.title}</h3>
                    <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">{proj.caption}</p>

                    {proj.forkable_steps.length > 0 && (
                      <div className="liquid-glass-sub rounded-[20px] p-3.5 space-y-1.5">
                        <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                          Process Steps
                        </p>
                        <ol className="list-decimal list-inside space-y-0.5 text-xs text-slate-600 dark:text-slate-300">
                          {proj.forkable_steps.map((step, i) => (
                            <li key={i}>{step}</li>
                          ))}
                        </ol>
                      </div>
                    )}

                    <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/70 dark:border-white/10">
                      <button
                        type="button"
                        disabled={rippledIds.has(proj.id)}
                        onClick={() => void handleRipple(proj.id)}
                        className={`px-3.5 py-1.5 rounded-full border text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                          rippledIds.has(proj.id)
                            ? 'bg-cyan-500/15 border-cyan-500/35 text-[#0E6B76] dark:text-cyan-300'
                            : 'liquid-glass-sub text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/[0.12]'
                        }`}
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>
                          {rippledIds.has(proj.id) ? 'Inspired Ripple Sent' : 'You Inspired Me (+1 Ripple)'}
                        </span>
                      </button>
                      <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {proj.ripple_count} ripple{proj.ripple_count === 1 ? '' : 's'}
                      </span>
                    </div>
                  </div>
                </LiquidGlassSurface>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
