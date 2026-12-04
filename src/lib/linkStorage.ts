import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';

export type AccountRole = 'student' | 'parent' | 'school';

export interface LinkVerificationDoc {
  id: string;
  request_id: string;
  requester_uid: string;
  requester_role: 'parent' | 'school';
  requester_name: string;
  requester_institution: string;
  student_uid: string;
  student_email: string;
  student_id_name: string;
  student_name: string;
  delivery_mode: 'email' | 'in_app_fallback';
  attempts: number;
  status: 'pending' | 'verified' | 'rejected' | 'expired';
  expires_at?: Timestamp;
  verified_at?: Timestamp | null;
  created_at?: Timestamp;
  updated_at?: Timestamp;
}

export interface ParentLinkDoc {
  id: string;
  parent_id: string;
  teen_id: string;
  parent_name?: string;
  student_id_name?: string;
  student_name?: string;
  relationship_status: 'pending' | 'verified' | 'revoked';
  demo_mode: boolean;
  verification_request_id?: string;
  verified_at?: Timestamp;
  created_at?: Timestamp;
}

export interface SchoolLinkDoc {
  id: string;
  school_id: string;
  student_uid: string;
  school_name: string;
  institution_name: string;
  student_id_name: string;
  student_name: string;
  relationship_status: 'verified';
  verification_request_id: string;
  verified_at?: Timestamp;
  created_at?: Timestamp;
}

export interface SnapshotAchievementSummary {
  id: string;
  title: string;
  subject: string;
  category: string;
  concept_tags: string[];
  verification_level: 'demonstrated' | 'parent';
  quiz_score: number;
  recovery_used: boolean;
  cryptographic_hash: string;
  parent_note: string;
  issued_date: string;
  verified_date: string;
}

export interface LinkedStudentSnapshotDoc {
  owner_id: string;
  full_name: string;
  id_name: string;
  age_band: '14-15' | '16-17';
  concepts_count: number;
  goals_count: number;
  recovery_wins_count: number;
  reported_count: number;
  safety_holds_count: number;
  recent_goals: Array<{ title: string; category: string }>;
  safety_summaries: Array<{
    flagged_reasons: string[];
    action_taken: string;
    target_type: string;
  }>;
  achievements_summary: SnapshotAchievementSummary[];
  updated_at?: Timestamp;
}

export function normalizeHandleInput(raw: string): string {
  return raw.trim().replace(/^@+/, '').toLowerCase();
}

export function validateHandleFormat(handle: string): { valid: boolean; reason?: string } {
  if (!handle) {
    return { valid: false, reason: 'Choose a unique @id_name handle.' };
  }
  if (handle.length < 3) {
    return { valid: false, reason: 'ID Name must be at least 3 characters.' };
  }
  if (handle.length > 24) {
    return { valid: false, reason: 'ID Name must be 24 characters or fewer.' };
  }
  if (!/^[a-z0-9_]{3,24}$/.test(handle)) {
    return { valid: false, reason: 'Use only lowercase letters, numbers, and underscores (_).' };
  }
  return { valid: true };
}

export async function sha256BrowserHex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', bytes);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function checkHandleAvailable(rawHandle: string): Promise<{
  normalized: string;
  valid: boolean;
  available: boolean;
  reason?: string;
}> {
  const normalized = normalizeHandleInput(rawHandle);
  const format = validateHandleFormat(normalized);
  if (!format.valid) {
    return { normalized, valid: false, available: false, reason: format.reason };
  }
  try {
    const snap = await getDoc(doc(db, 'handles', normalized));
    if (snap.exists()) {
      return {
        normalized,
        valid: true,
        available: false,
        reason: `@${normalized} is already taken. Try adding numbers or an underscore.`,
      };
    }
    return { normalized, valid: true, available: true };
  } catch {
    return {
      normalized,
      valid: true,
      available: false,
      reason: 'Could not verify handle uniqueness right now.',
    };
  }
}

export interface SendCodeResponse {
  request_id: string;
  student_uid: string;
  student_id_name: string;
  student_name: string;
  requester_role: 'parent' | 'school';
  delivery_mode: 'email' | 'in_app_fallback';
  expires_at: string;
  dev_preview_code?: string;
}

export async function sendStudentVerificationCode(
  getIdToken: () => Promise<string>,
  studentIdentifier: string
): Promise<SendCodeResponse> {
  const token = await getIdToken();
  const resp = await fetch('/api/links/send-code', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ student_identifier: studentIdentifier.trim() }),
  });
  const data = (await resp.json()) as SendCodeResponse & { error?: string };
  if (!resp.ok) {
    throw new Error(data.error || 'Could not send 6-digit verification code.');
  }
  return data;
}

export async function verifyStudentOtpCode(
  getIdToken: () => Promise<string>,
  requestId: string,
  code: string
): Promise<{
  status: 'verified';
  link_id: string;
  requester_role: 'parent' | 'school';
  student_uid: string;
  student_id_name: string;
  student_name: string;
}> {
  const token = await getIdToken();
  const resp = await fetch('/api/links/verify-code', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ request_id: requestId, code: code.trim() }),
  });
  const data = (await resp.json()) as {
    status: 'verified';
    link_id: string;
    requester_role: 'parent' | 'school';
    student_uid: string;
    student_id_name: string;
    student_name: string;
    error?: string;
  };
  if (!resp.ok) {
    throw new Error(data.error || 'Invalid or expired verification code.');
  }
  return data;
}

export async function respondToLinkRequest(
  getIdToken: () => Promise<string>,
  requestId: string,
  decision: 'confirm' | 'reject'
): Promise<{ status: 'verified' | 'rejected'; requester_role: 'parent' | 'school' }> {
  const token = await getIdToken();
  const resp = await fetch('/api/links/respond', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ request_id: requestId, decision }),
  });
  const data = (await resp.json()) as {
    status: 'verified' | 'rejected';
    requester_role: 'parent' | 'school';
    error?: string;
  };
  if (!resp.ok) {
    throw new Error(data.error || 'Could not update link request.');
  }
  return data;
}

export function subscribeToIncomingLinkRequests(
  studentUid: string,
  onData: (items: LinkVerificationDoc[]) => void
): () => void {
  return onSnapshot(
    query(collection(db, 'link_verifications'), where('student_uid', '==', studentUid)),
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<LinkVerificationDoc, 'id'>) }))
        .sort((a, b) => (b.created_at?.toMillis() ?? 0) - (a.created_at?.toMillis() ?? 0));
      onData(items);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'link_verifications')
  );
}

export function subscribeToOutgoingLinkRequests(
  requesterUid: string,
  onData: (items: LinkVerificationDoc[]) => void
): () => void {
  return onSnapshot(
    query(collection(db, 'link_verifications'), where('requester_uid', '==', requesterUid)),
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<LinkVerificationDoc, 'id'>) }))
        .sort((a, b) => (b.created_at?.toMillis() ?? 0) - (a.created_at?.toMillis() ?? 0));
      onData(items);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'link_verifications')
  );
}

export function subscribeToParentLinks(
  parentUid: string,
  onData: (links: ParentLinkDoc[]) => void
): () => void {
  return onSnapshot(
    query(collection(db, 'parent_links'), where('parent_id', '==', parentUid)),
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<ParentLinkDoc, 'id'>) }))
        .sort((a, b) => (b.verified_at?.toMillis() ?? 0) - (a.verified_at?.toMillis() ?? 0));
      onData(items);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'parent_links')
  );
}

export function subscribeToSchoolLinks(
  schoolUid: string,
  onData: (links: SchoolLinkDoc[]) => void
): () => void {
  return onSnapshot(
    query(collection(db, 'school_links'), where('school_id', '==', schoolUid)),
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<SchoolLinkDoc, 'id'>) }))
        .sort((a, b) => (b.verified_at?.toMillis() ?? 0) - (a.verified_at?.toMillis() ?? 0));
      onData(items);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'school_links')
  );
}

export function subscribeToStudentParentLinks(
  studentUid: string,
  onData: (links: ParentLinkDoc[]) => void
): () => void {
  return onSnapshot(
    query(collection(db, 'parent_links'), where('teen_id', '==', studentUid)),
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<ParentLinkDoc, 'id'>) }))
        .filter((l) => !l.demo_mode && l.parent_id !== studentUid);
      onData(items);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'parent_links')
  );
}

export function subscribeToStudentSchoolLinks(
  studentUid: string,
  onData: (links: SchoolLinkDoc[]) => void
): () => void {
  return onSnapshot(
    query(collection(db, 'school_links'), where('student_uid', '==', studentUid)),
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SchoolLinkDoc, 'id'>) })));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'school_links')
  );
}

export async function removeVerifiedParentLink(linkId: string): Promise<void> {
  await deleteDoc(doc(db, 'parent_links', linkId));
}

export async function removeVerifiedSchoolLink(linkId: string): Promise<void> {
  await deleteDoc(doc(db, 'school_links', linkId));
}

export function subscribeToLinkedStudentSnapshot(
  studentUid: string,
  onData: (snapshot: LinkedStudentSnapshotDoc | null) => void
): () => void {
  return onSnapshot(
    doc(db, 'linked_student_snapshots', studentUid),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(snap.data() as LinkedStudentSnapshotDoc);
    },
    () => {
      onData(null);
    }
  );
}

export async function syncMyStudentSnapshot(params: {
  uid: string;
  fullName: string;
  idName: string;
  ageBand: '14-15' | '16-17';
}): Promise<void> {
  try {
    const [achSnap, nodesSnap, goalsSnap, sessionsSnap, postsSnap, projectsSnap, safetySnap] =
      await Promise.all([
        getDocs(query(collection(db, 'achievements'), where('owner_id', '==', params.uid))),
        getDocs(query(collection(db, 'knowledge_nodes'), where('owner_id', '==', params.uid))),
        getDocs(query(collection(db, 'goals'), where('owner_id', '==', params.uid))),
        getDocs(query(collection(db, 'study_sessions'), where('owner_id', '==', params.uid))),
        getDocs(query(collection(db, 'study_posts'), where('owner_id', '==', params.uid))),
        getDocs(query(collection(db, 'projects'), where('owner_id', '==', params.uid))),
        getDocs(query(collection(db, 'safety_cases'), where('owner_id', '==', params.uid))),
      ]);

    const achievementsSummary: SnapshotAchievementSummary[] = achSnap.docs
      .map((d) => {
        const a = d.data();
        const issuedDate =
          typeof a.issued_at?.toDate === 'function'
            ? (a.issued_at.toDate() as Date).toISOString().slice(0, 10)
            : '';
        const verifiedDate =
          typeof a.verified_at?.toDate === 'function'
            ? (a.verified_at.toDate() as Date).toISOString().slice(0, 10)
            : '';
        return {
          id: d.id,
          title: String(a.title || 'Milestone').slice(0, 140),
          subject: String(a.subject || 'Learning').slice(0, 80),
          category: String(a.category || 'Learning').slice(0, 40),
          concept_tags: Array.isArray(a.concept_tags)
            ? a.concept_tags.filter((t): t is string => typeof t === 'string').slice(0, 6)
            : [],
          verification_level: a.verification_level === 'parent' ? ('parent' as const) : ('demonstrated' as const),
          quiz_score: Math.max(0, Math.min(100, Math.round(Number(a.quiz_score) || 0))),
          recovery_used: Boolean(a.recovery_used),
          cryptographic_hash: String(a.cryptographic_hash || '').slice(0, 64),
          parent_note: String(a.parent_note || '').slice(0, 300),
          issued_date: issuedDate,
          verified_date: verifiedDate,
        };
      })
      .sort((a, b) => b.issued_date.localeCompare(a.issued_date))
      .slice(0, 25);

    const recentGoals = goalsSnap.docs
      .map((d) => ({
        title: String(d.data().title || 'Project Goal').slice(0, 140),
        category: String(d.data().category || 'Project').slice(0, 60),
      }))
      .slice(0, 8);

    const safetySummaries = safetySnap.docs
      .map((d) => ({
        flagged_reasons: Array.isArray(d.data().flagged_reasons)
          ? d.data().flagged_reasons.filter((r: unknown): r is string => typeof r === 'string').slice(0, 5)
          : [],
        action_taken: String(d.data().action_taken || ''),
        target_type: String(d.data().target_type || ''),
      }))
      .slice(0, 10);

    const recoveryWinsCount = Math.max(
      achSnap.docs.filter((d) => Boolean(d.data().recovery_used)).length,
      sessionsSnap.docs.filter((d) => Boolean(d.data().recovery_completed)).length
    );

    const userProjectsCount = projectsSnap.docs.filter((d) => !d.id.startsWith('seed_')).length;

    await setDoc(doc(db, 'linked_student_snapshots', params.uid), {
      owner_id: params.uid,
      full_name: params.fullName.trim().slice(0, 80) || 'Student',
      id_name: params.idName,
      age_band: params.ageBand,
      concepts_count: nodesSnap.size,
      goals_count: goalsSnap.size,
      recovery_wins_count: recoveryWinsCount,
      reported_count: postsSnap.size + goalsSnap.size + userProjectsCount,
      safety_holds_count: safetySnap.size,
      recent_goals: recentGoals,
      safety_summaries: safetySummaries,
      achievements_summary: achievementsSummary,
      updated_at: serverTimestamp(),
    });
  } catch {
    // Non-blocking background snapshot sync for linked parents/schools
  }
}
