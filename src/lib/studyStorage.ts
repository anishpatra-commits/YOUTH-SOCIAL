import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';

export type DemoRole = 'teen' | 'parent' | 'school' | 'admin';
export type DifficultyTier = 'beginner' | 'intermediate' | 'advanced' | 'exam_prep';
export type AchievementCategory =
  | 'Learning'
  | 'Creation'
  | 'Practice'
  | 'Improvement'
  | 'Contribution'
  | 'Resilience'
  | 'Exploration';

export interface StudySessionRecord {
  id: string;
  owner_id: string;
  subject: string;
  curriculum_topic: string;
  difficulty: DifficultyTier;
  material_hash: string;
  input_type: 'notes' | 'image' | 'pdf';
  mode: 'quiz' | 'live_oral';
  concept_tags: string[];
  missed_tags: string[];
  score: number;
  mastery_state: 'in_progress' | 'needs_recovery' | 'demonstrated';
  recovery_completed: boolean;
  expires_at?: Timestamp;
  created_at?: Timestamp;
  updated_at?: Timestamp;
}

export interface AchievementRecord {
  id: string;
  owner_id: string;
  parent_id: string;
  session_id: string;
  category: AchievementCategory;
  title: string;
  subject: string;
  concept_tags: string[];
  verification_level: 'demonstrated' | 'parent';
  quiz_score: number;
  recovery_used: boolean;
  cryptographic_hash: string;
  proof_artifact_svg?: string;
  proof_artifact_url?: string;
  parent_note: string;
  issued_at?: Timestamp;
  verified_at?: Timestamp | null;
}

export interface StudyPostRecord {
  id: string;
  owner_id: string;
  session_id: string;
  author_handle: string;
  subject: string;
  title: string;
  reflection_text: string;
  concept_tags: string[];
  safety_status: 'approved';
  learning_effort_tier: number;
  created_at?: Timestamp;
}

export interface SafetyCaseRecord {
  id: string;
  owner_id: string;
  target_type: 'study_post' | 'study_material' | 'circle_project';
  project_id?: string;
  excerpt?: string;
  action_taken: 'blocked_pii' | 'held_bullying' | 'held_safety' | 'crisis_escalation';
  flagged_reasons: string[];
  max_risk_score: number;
  confidence: number;
  review_status?: 'pending' | 'approved' | 'rejected' | 'resolved_blocked';
  reviewer_note?: string;
  reviewed_at?: Timestamp | null;
  created_at?: Timestamp;
}

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
}

function sanitizeTags(tags: string[], fallback: string): string[] {
  const cleaned = tags
    .map((t) => t.trim().slice(0, 80))
    .filter((t) => t.length > 0)
    .slice(0, 10);
  return cleaned.length > 0 ? cleaned : [fallback.slice(0, 80) || 'Study Concept'];
}

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function upsertVerifiedPassport(params: {
  cryptographic_hash: string;
  owner_id: string;
  title: string;
  subject: string;
  verification_level: 'demonstrated' | 'parent';
  quiz_score: number;
  recovery_used: boolean;
  proof_artifact_svg?: string;
  issued_date?: string;
  verified_at_date?: string;
}): Promise<void> {
  if (!/^[a-f0-9]{64}$/.test(params.cryptographic_hash)) return;
  const passportRef = doc(db, 'verified_passports', params.cryptographic_hash);
  try {
    const snap = await getDoc(passportRef);
    const svgClean = (params.proof_artifact_svg ?? '').trim().slice(0, 8000);
    if (!snap.exists()) {
      await setDoc(passportRef, {
        cryptographic_hash: params.cryptographic_hash,
        owner_id: params.owner_id,
        title: params.title.trim().slice(0, 140),
        subject: params.subject.trim().slice(0, 80),
        verification_level: params.verification_level,
        quiz_score: Math.max(0, Math.min(100, Math.round(params.quiz_score))),
        recovery_used: Boolean(params.recovery_used),
        proof_artifact_svg: svgClean,
        issued_date: (params.issued_date || todayIsoDate()).slice(0, 10),
        verified_at_date:
          params.verification_level === 'parent'
            ? (params.verified_at_date || todayIsoDate()).slice(0, 10)
            : '',
        created_at: serverTimestamp(),
      });
    } else if (params.verification_level === 'parent') {
      await updateDoc(passportRef, {
        verification_level: 'parent',
        proof_artifact_svg: svgClean,
        verified_at_date: (params.verified_at_date || todayIsoDate()).slice(0, 10),
      });
    }
  } catch {
    // Non-blocking sync for public verification lookup
  }
}

export async function createStudySessionDoc(params: {
  sessionId: string;
  uid: string;
  subject: string;
  curriculum_topic: string;
  difficulty: DifficultyTier;
  material_hash: string;
  input_type: 'notes' | 'image' | 'pdf';
  mode?: 'quiz' | 'live_oral';
  concept_tags: string[];
}): Promise<void> {
  const id = sanitizeId(params.sessionId);
  const path = `study_sessions/${id}`;
  const expiresDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

  try {
    await setDoc(doc(db, 'study_sessions', id), {
      owner_id: params.uid,
      subject: params.subject.trim().slice(0, 80),
      curriculum_topic: params.curriculum_topic.trim().slice(0, 140),
      difficulty: params.difficulty,
      material_hash: params.material_hash,
      input_type: params.input_type,
      mode: params.mode === 'live_oral' ? 'live_oral' : 'quiz',
      concept_tags: sanitizeTags(params.concept_tags, params.subject),
      missed_tags: [],
      score: 0,
      mastery_state: 'in_progress',
      recovery_completed: false,
      expires_at: Timestamp.fromDate(expiresDate),
      created_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateStudySessionResult(params: {
  sessionId: string;
  missed_tags: string[];
  score: number;
  mastery_state: 'needs_recovery' | 'demonstrated';
  recovery_completed: boolean;
}): Promise<void> {
  const id = sanitizeId(params.sessionId);
  const path = `study_sessions/${id}`;

  try {
    await updateDoc(doc(db, 'study_sessions', id), {
      missed_tags: params.missed_tags.map((t) => t.trim().slice(0, 80)).filter(Boolean).slice(0, 10),
      score: Math.max(0, Math.min(100, Math.round(params.score))),
      mastery_state: params.mastery_state,
      recovery_completed: params.recovery_completed,
      updated_at: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function issueDemonstratedAchievement(params: {
  achievementId: string;
  uid: string;
  sessionId: string;
  title: string;
  subject: string;
  concept_tags: string[];
  quiz_score: number;
  recovery_used: boolean;
  cryptographic_hash: string;
  proof_artifact_svg?: string;
}): Promise<void> {
  const achId = sanitizeId(params.achievementId);
  const sessId = sanitizeId(params.sessionId);
  const path = `achievements/${achId}`;

  try {
    await setDoc(doc(db, 'achievements', achId), {
      owner_id: params.uid,
      parent_id: params.uid,
      session_id: sessId,
      category: params.recovery_used ? 'Resilience' : 'Learning',
      title: params.title.trim().slice(0, 140),
      subject: params.subject.trim().slice(0, 80),
      concept_tags: sanitizeTags(params.concept_tags, params.subject),
      verification_level: 'demonstrated',
      quiz_score: Math.max(0, Math.min(100, Math.round(params.quiz_score))),
      recovery_used: params.recovery_used,
      cryptographic_hash: params.cryptographic_hash,
      proof_artifact_svg: (params.proof_artifact_svg ?? '').trim().slice(0, 8000),
      proof_artifact_url: '',
      parent_note: '',
      issued_at: serverTimestamp(),
      verified_at: null,
    });

    await upsertVerifiedPassport({
      cryptographic_hash: params.cryptographic_hash,
      owner_id: params.uid,
      title: params.title,
      subject: params.subject,
      verification_level: 'demonstrated',
      quiz_score: params.quiz_score,
      recovery_used: params.recovery_used,
      proof_artifact_svg: params.proof_artifact_svg,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function approveAchievementByParent(params: {
  achievementId: string;
  parentNote?: string;
  proofArtifactSvg?: string;
  cryptographicHash?: string;
  achievement?: AchievementRecord;
}): Promise<void> {
  const achId = sanitizeId(params.achievementId);
  const path = `achievements/${achId}`;

  try {
    const payload: Record<string, unknown> = {
      verification_level: 'parent',
      verified_at: serverTimestamp(),
      parent_note: (params.parentNote ?? 'Milestone verified by parent.').trim().slice(0, 300),
      proof_artifact_svg: (params.proofArtifactSvg ?? '').trim().slice(0, 8000),
      proof_artifact_url: '',
    };
    if (params.cryptographicHash && /^[a-f0-9]{64}$/.test(params.cryptographicHash)) {
      payload.cryptographic_hash = params.cryptographicHash;
    }
    await updateDoc(doc(db, 'achievements', achId), payload);

    const targetHash =
      params.cryptographicHash && /^[a-f0-9]{64}$/.test(params.cryptographicHash)
        ? params.cryptographicHash
        : params.achievement?.cryptographic_hash;

    if (targetHash && params.achievement) {
      await upsertVerifiedPassport({
        cryptographic_hash: targetHash,
        owner_id: params.achievement.owner_id,
        title: params.achievement.title,
        subject: params.achievement.subject,
        verification_level: 'parent',
        quiz_score: params.achievement.quiz_score,
        recovery_used: params.achievement.recovery_used,
        proof_artifact_svg: params.proofArtifactSvg || params.achievement.proof_artifact_svg,
        issued_date: params.achievement.issued_at
          ? params.achievement.issued_at.toDate().toISOString().slice(0, 10)
          : todayIsoDate(),
        verified_at_date: todayIsoDate(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateAchievementProofArtifact(params: {
  achievementId: string;
  proofArtifactSvg: string;
  cryptographicHash: string;
  achievement?: AchievementRecord;
}): Promise<void> {
  const achId = sanitizeId(params.achievementId);
  const path = `achievements/${achId}`;

  try {
    await updateDoc(doc(db, 'achievements', achId), {
      proof_artifact_svg: params.proofArtifactSvg.trim().slice(0, 8000),
      proof_artifact_url: '',
      cryptographic_hash: params.cryptographicHash,
    });

    if (params.achievement) {
      await upsertVerifiedPassport({
        cryptographic_hash: params.cryptographicHash,
        owner_id: params.achievement.owner_id,
        title: params.achievement.title,
        subject: params.achievement.subject,
        verification_level: params.achievement.verification_level,
        quiz_score: params.achievement.quiz_score,
        recovery_used: params.achievement.recovery_used,
        proof_artifact_svg: params.proofArtifactSvg,
        issued_date: params.achievement.issued_at
          ? params.achievement.issued_at.toDate().toISOString().slice(0, 10)
          : todayIsoDate(),
        verified_at_date: params.achievement.verified_at
          ? params.achievement.verified_at.toDate().toISOString().slice(0, 10)
          : '',
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveApprovedStudyPost(params: {
  postId: string;
  uid: string;
  sessionId: string;
  author_handle: string;
  subject: string;
  title: string;
  reflection_text: string;
  concept_tags: string[];
  learning_effort_tier: number;
}): Promise<void> {
  const id = sanitizeId(params.postId);
  const sessId = sanitizeId(params.sessionId);
  const path = `study_posts/${id}`;

  try {
    await setDoc(doc(db, 'study_posts', id), {
      owner_id: params.uid,
      session_id: sessId,
      author_handle: params.author_handle.trim().slice(0, 60) || 'Learner',
      subject: params.subject.trim().slice(0, 80),
      title: params.title.trim().slice(0, 140),
      reflection_text: params.reflection_text.trim().slice(0, 1500),
      concept_tags: sanitizeTags(params.concept_tags, params.subject),
      safety_status: 'approved',
      learning_effort_tier: Math.max(0, Math.min(3, Math.round(params.learning_effort_tier))),
      created_at: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function logSafetyCase(params: {
  caseId: string;
  uid: string;
  target_type: 'study_post' | 'study_material' | 'circle_project';
  project_id?: string;
  excerpt?: string;
  action_taken: 'blocked_pii' | 'held_bullying' | 'held_safety' | 'crisis_escalation';
  flagged_reasons: string[];
  max_risk_score: number;
  confidence: number;
  review_status?: 'pending' | 'resolved_blocked';
}): Promise<void> {
  const id = sanitizeId(params.caseId);
  const path = `safety_cases/${id}`;

  try {
    const payload: Record<string, unknown> = {
      owner_id: params.uid,
      target_type: params.target_type,
      action_taken: params.action_taken,
      flagged_reasons: sanitizeTags(params.flagged_reasons, 'Safety policy check'),
      max_risk_score: Math.max(0, Math.min(1, params.max_risk_score)),
      confidence: Math.max(0, Math.min(1, params.confidence)),
      created_at: serverTimestamp(),
    };
    if (params.project_id) {
      payload.project_id = sanitizeId(params.project_id);
    }
    if (params.excerpt) {
      payload.excerpt = params.excerpt.trim().slice(0, 300);
    }
    if (params.review_status) {
      payload.review_status = params.review_status;
    }
    await setDoc(doc(db, 'safety_cases', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
