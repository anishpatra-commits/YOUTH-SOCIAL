import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { upsertVerifiedPassport, type AchievementRecord } from './studyStorage';

export type CircleAgeBand = '14-15' | '16-17';

export type CoopStatusTag =
  | 'Deep Work'
  | 'Revising Notes'
  | 'Building Prototype'
  | 'Passed Proof Check!'
  | '5m Break';

export type CoopPingType = 'Keep going!' | 'Nice milestone!';

export const COOP_STATUS_TAGS: CoopStatusTag[] = [
  'Deep Work',
  'Revising Notes',
  'Building Prototype',
  'Passed Proof Check!',
  '5m Break',
];

export const COOP_PING_TYPES: CoopPingType[] = ['Keep going!', 'Nice milestone!'];

export interface CircleDoc {
  id: string;
  circle_id: string;
  visibility: 'private_circle';
  name: string;
  age_band: CircleAgeBand;
  description: string;
  created_at?: Timestamp;
}

export interface CircleProjectDoc {
  id: string;
  owner_id: string;
  circle_id: string;
  age_band: CircleAgeBand;
  author_handle: string;
  title: string;
  category: string;
  caption: string;
  forkable_steps: string[];
  has_verified_image: boolean;
  exif_bytes_stripped: number;
  effort_tier: number;
  ripple_count: number;
  moderation_state: 'pending' | 'approved' | 'held' | 'rejected';
  reviewed_at?: Timestamp | null;
  created_at?: Timestamp;
  updated_at?: Timestamp;
}

export interface CoopParticipant {
  uid: string;
  handle: string;
  status_tag: CoopStatusTag;
  current_goal_title: string;
  joined_at_ms: number;
}

export interface CoopPing {
  id: string;
  from_uid: string;
  from_handle: string;
  ping_type: CoopPingType;
  created_at_ms: number;
}

export interface CoopRoomDoc {
  id: string;
  room_id: string;
  circle_id: string;
  age_band: CircleAgeBand;
  max_capacity: 4;
  timer_end: Timestamp;
  active_participants: CoopParticipant[];
  recent_pings: CoopPing[];
  updated_at?: Timestamp;
}

export interface ConsentRecordDoc {
  id: string;
  parent_id: string;
  teen_id: string;
  purpose: string;
  policy_version: string;
  status: 'granted' | 'withdrawn';
  created_at?: Timestamp;
}

export interface VerifiedPassportDoc {
  cryptographic_hash: string;
  owner_id: string;
  title: string;
  subject: string;
  verification_level: 'demonstrated' | 'parent';
  quiz_score: number;
  recovery_used: boolean;
  proof_artifact_svg: string;
  issued_date: string;
  verified_at_date: string;
}

export const PRIVATE_CIRCLES: Array<{
  circle_id: string;
  name: string;
  age_band: CircleAgeBand;
  description: string;
}> = [
  {
    circle_id: 'circle_14_15_builders',
    name: 'Makers & Science Circle (14–15)',
    age_band: '14-15',
    description:
      'Private club circle for ages 14–15 sharing physics prototypes, biology logs, and silent 25-minute Co-Op sprints.',
  },
  {
    circle_id: 'circle_14_15_study',
    name: 'Logic & Literature Circle (14–15)',
    age_band: '14-15',
    description:
      'Private study group for ages 14–15 sharing concise concept notes, math proofs, and book reflections.',
  },
  {
    circle_id: 'circle_16_17_stem',
    name: 'STEM Lab & Research Circle (16–17)',
    age_band: '16-17',
    description:
      'Private cohort for ages 16–17 focused on microcontroller builds, chemistry experiments, and college-prep projects.',
  },
  {
    circle_id: 'circle_16_17_code',
    name: 'Code & Design Portfolio Circle (16–17)',
    age_band: '16-17',
    description:
      'Private builders circle for ages 16–17 shipping open algorithms, climate models, and clean prototypes.',
  },
];

const SEED_CIRCLE_PROJECTS: Array<{
  id: string;
  circle_id: string;
  age_band: CircleAgeBand;
  author_handle: string;
  title: string;
  category: string;
  caption: string;
  forkable_steps: string[];
  effort_tier: number;
}> = [
  {
    id: 'seed_circle_proj_14_optics',
    circle_id: 'circle_14_15_builders',
    age_band: '14-15',
    author_handle: 'Aarav',
    title: 'Cardboard Spectroscope Calibration Log',
    category: 'Physics & Optics',
    caption:
      'Cut a 45-degree diffraction grating slot in a recycled box and mapped sodium vs LED emission bands in my notebook.',
    forkable_steps: [
      'Build light-tight slit from black cardboard',
      'Mount salvaged CD grating at 45 degrees',
      'Sketch wavelength bands under 3 light sources',
    ],
    effort_tier: 3,
  },
  {
    id: 'seed_circle_proj_14_logic',
    circle_id: 'circle_14_15_study',
    age_band: '14-15',
    author_handle: 'Diya',
    title: 'Two-Minute Active Recall Deck on Photosynthesis',
    category: 'Biology',
    caption:
      'Condensed light-dependent vs Calvin cycle inputs into 5 index cards and tested myself without peeking.',
    forkable_steps: [
      'Diagram thylakoid ATP synthesis',
      'Compare RuBisCO carbon fixation inputs',
      'Pass a 90s oral defense',
    ],
    effort_tier: 2,
  },
  {
    id: 'seed_circle_proj_16_hydro',
    circle_id: 'circle_16_17_stem',
    age_band: '16-17',
    author_handle: 'Kabir',
    title: 'Solar Micro-Irrigator Soil Moisture Threshold Test',
    category: 'Environmental STEM',
    caption:
      'Logged voltage divider readings across dry and damp potting soil to eliminate false pump triggers before soldering.',
    forkable_steps: [
      'Measure resistive vs capacitive probe drift',
      'Plot hysteresis threshold in notebook',
      'Test 10-second pump duty cycle outdoors',
    ],
    effort_tier: 3,
  },
  {
    id: 'seed_circle_proj_16_graph',
    circle_id: 'circle_16_17_code',
    age_band: '16-17',
    author_handle: 'Sana',
    title: 'Visualizing Dijkstra vs A* Heuristic Grids',
    category: 'Computer Science',
    caption:
      'Compared visited node counts across 20 obstacle mazes and wrote a clean proof of why Manhattan distance stays admissible.',
    forkable_steps: [
      'Implement priority queue grid search',
      'Log explored cells on 4 maze layouts',
      'Verify admissibility condition on paper',
    ],
    effort_tier: 3,
  },
];

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
}

export async function ensureCirclesAndSamplesSeeded(uid: string): Promise<void> {
  try {
    for (const c of PRIVATE_CIRCLES) {
      const ref = doc(db, 'circles', c.circle_id);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          circle_id: c.circle_id,
          visibility: 'private_circle',
          name: c.name,
          age_band: c.age_band,
          description: c.description,
          created_at: serverTimestamp(),
        });
      }
    }

    const existingApproved = await getDocs(
      query(collection(db, 'projects'), where('moderation_state', '==', 'approved'))
    );
    const existingIds = new Set(existingApproved.docs.map((d) => d.id));

    for (const p of SEED_CIRCLE_PROJECTS) {
      if (existingIds.has(p.id)) continue;
      try {
        await setDoc(doc(db, 'projects', p.id), {
          owner_id: uid,
          circle_id: p.circle_id,
          age_band: p.age_band,
          author_handle: p.author_handle,
          title: p.title,
          category: p.category,
          caption: p.caption,
          forkable_steps: p.forkable_steps,
          has_verified_image: false,
          exif_bytes_stripped: 0,
          effort_tier: p.effort_tier,
          ripple_count: 0,
          moderation_state: 'approved',
          created_at: serverTimestamp(),
          updated_at: serverTimestamp(),
        });
      } catch {
        // Ignore if concurrently seeded by another user
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'circles_seed');
  }
}

export async function createModeratedCircleProject(params: {
  projectId: string;
  uid: string;
  circleId: string;
  ageBand: CircleAgeBand;
  authorHandle: string;
  title: string;
  category: string;
  caption: string;
  forkableSteps: string[];
  hasVerifiedImage: boolean;
  exifBytesStripped: number;
  effortTier: number;
  moderationState: 'approved' | 'held';
}): Promise<void> {
  const id = sanitizeId(params.projectId);
  const path = `projects/${id}`;
  const cleanSteps = params.forkableSteps
    .map((s) => s.trim().slice(0, 100))
    .filter(Boolean)
    .slice(0, 6);

  try {
    await setDoc(doc(db, 'projects', id), {
      owner_id: params.uid,
      circle_id: sanitizeId(params.circleId),
      age_band: params.ageBand,
      author_handle: params.authorHandle.trim().slice(0, 60) || 'Learner',
      title: params.title.trim().slice(0, 140),
      category: params.category.trim().slice(0, 60),
      caption: params.caption.trim().slice(0, 1200),
      forkable_steps: cleanSteps.length > 0 ? cleanSteps : ['Document prototype steps'],
      has_verified_image: params.hasVerifiedImage,
      exif_bytes_stripped: Math.max(0, Math.round(params.exifBytesStripped)),
      effort_tier: Math.max(0, Math.min(3, Math.round(params.effortTier))),
      ripple_count: 0,
      moderation_state: params.moderationState,
      created_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function incrementCircleProjectRipple(projectId: string): Promise<void> {
  const id = sanitizeId(projectId);
  const ref = doc(db, 'projects', id);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const current = snap.data() as CircleProjectDoc;
      if (current.moderation_state !== 'approved') return;
      tx.update(ref, {
        ripple_count: (current.ripple_count ?? 0) + 1,
        updated_at: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `projects/${id}`);
  }
}

export async function joinCoopFocusRoom(params: {
  roomId: string;
  circleId: string;
  ageBand: CircleAgeBand;
  uid: string;
  handle: string;
  statusTag: CoopStatusTag;
  currentGoalTitle: string;
}): Promise<void> {
  const roomId = sanitizeId(params.roomId);
  const ref = doc(db, 'coop_rooms', roomId);
  const nowMs = Date.now();
  const cleanParticipant: CoopParticipant = {
    uid: params.uid,
    handle: params.handle.trim().slice(0, 60) || 'Learner',
    status_tag: params.statusTag,
    current_goal_title: params.currentGoalTitle.trim().slice(0, 100) || 'Deep Focus Sprint',
    joined_at_ms: nowMs,
  };

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        tx.set(ref, {
          room_id: roomId,
          circle_id: sanitizeId(params.circleId),
          age_band: params.ageBand,
          max_capacity: 4,
          timer_end: Timestamp.fromMillis(nowMs + 25 * 60 * 1000),
          active_participants: [cleanParticipant],
          recent_pings: [],
          updated_at: serverTimestamp(),
        });
        return;
      }

      const data = snap.data() as CoopRoomDoc;
      // Expire participants older than 2 hours
      const existingOthers = (data.active_participants ?? []).filter(
        (p) => p.uid !== params.uid && nowMs - (p.joined_at_ms || 0) < 2 * 60 * 60 * 1000
      );

      if (existingOthers.length >= 4) {
        throw new Error('This Co-Op Focus Room currently has 4/4 learners. Check another circle or retry shortly.');
      }

      const timerEndMs = data.timer_end?.toMillis() ?? 0;
      const nextTimerEnd =
        timerEndMs > nowMs ? data.timer_end : Timestamp.fromMillis(nowMs + 25 * 60 * 1000);

      tx.update(ref, {
        timer_end: nextTimerEnd,
        active_participants: [...existingOthers, cleanParticipant],
        updated_at: serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof Error && err.message.includes('4/4 learners')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `coop_rooms/${roomId}`);
  }
}

export async function updateCoopStatusTag(params: {
  roomId: string;
  uid: string;
  statusTag: CoopStatusTag;
  currentGoalTitle?: string;
}): Promise<void> {
  const roomId = sanitizeId(params.roomId);
  const ref = doc(db, 'coop_rooms', roomId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const data = snap.data() as CoopRoomDoc;
      const updated = (data.active_participants ?? []).map((p) =>
        p.uid === params.uid
          ? {
              ...p,
              status_tag: params.statusTag,
              current_goal_title: params.currentGoalTitle
                ? params.currentGoalTitle.trim().slice(0, 100)
                : p.current_goal_title,
            }
          : p
      );
      tx.update(ref, {
        active_participants: updated,
        updated_at: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `coop_rooms/${roomId}`);
  }
}

export async function sendCoopEncouragementPing(params: {
  roomId: string;
  uid: string;
  handle: string;
  pingType: CoopPingType;
}): Promise<void> {
  const roomId = sanitizeId(params.roomId);
  const ref = doc(db, 'coop_rooms', roomId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const data = snap.data() as CoopRoomDoc;
      const nextPing: CoopPing = {
        id: `ping_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        from_uid: params.uid,
        from_handle: params.handle.trim().slice(0, 60) || 'Learner',
        ping_type: params.pingType,
        created_at_ms: Date.now(),
      };
      const merged = [nextPing, ...(data.recent_pings ?? [])].slice(0, 8);
      tx.update(ref, {
        recent_pings: merged,
        updated_at: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `coop_rooms/${roomId}`);
  }
}

export async function leaveCoopFocusRoom(params: { roomId: string; uid: string }): Promise<void> {
  const roomId = sanitizeId(params.roomId);
  const ref = doc(db, 'coop_rooms', roomId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const data = snap.data() as CoopRoomDoc;
      const remaining = (data.active_participants ?? []).filter((p) => p.uid !== params.uid);
      tx.update(ref, {
        active_participants: remaining,
        updated_at: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `coop_rooms/${roomId}`);
  }
}

export async function restartCoopFocusTimer(roomId: string): Promise<void> {
  const id = sanitizeId(roomId);
  const ref = doc(db, 'coop_rooms', id);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      tx.update(ref, {
        timer_end: Timestamp.fromMillis(Date.now() + 25 * 60 * 1000),
        updated_at: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `coop_rooms/${id}`);
  }
}

export async function reviewHeldSafetyCase(params: {
  caseId: string;
  projectId?: string;
  decision: 'approved' | 'rejected';
  reviewerNote?: string;
}): Promise<void> {
  const caseId = sanitizeId(params.caseId);
  const note = (
    params.reviewerNote ||
    (params.decision === 'approved'
      ? 'Reviewed and cleared for circle feed.'
      : 'Kept private; please revise before posting.')
  )
    .trim()
    .slice(0, 280);

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'safety_cases', caseId), {
      review_status: params.decision,
      reviewer_note: note,
      reviewed_at: serverTimestamp(),
    });

    if (params.projectId) {
      const projId = sanitizeId(params.projectId);
      const projSnap = await getDoc(doc(db, 'projects', projId));
      if (projSnap.exists()) {
        batch.update(doc(db, 'projects', projId), {
          moderation_state: params.decision,
          reviewed_at: serverTimestamp(),
          updated_at: serverTimestamp(),
        });
      }
    }

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `safety_cases/${caseId}`);
  }
}

export async function appendConsentRecord(params: {
  parentId: string;
  teenId: string;
  purpose: string;
  policyVersion: string;
  status: 'granted' | 'withdrawn';
}): Promise<void> {
  const consentId = `consent_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `consents/${consentId}`;
  try {
    await setDoc(doc(db, 'consents', consentId), {
      parent_id: params.parentId,
      teen_id: params.teenId,
      purpose: params.purpose.trim().slice(0, 120),
      policy_version: params.policyVersion.trim().slice(0, 40),
      status: params.status,
      created_at: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function exportTeenDataJson(uid: string): Promise<string> {
  const [
    userSnap,
    statsSnap,
    sessionsSnap,
    postsSnap,
    achievementsSnap,
    goalsSnap,
    nodesSnap,
    projectsSnap,
    consentsSnap,
    safetySnap,
  ] = await Promise.all([
    getDoc(doc(db, 'users', uid)),
    getDoc(doc(db, 'user_stats', uid)),
    getDocs(query(collection(db, 'study_sessions'), where('owner_id', '==', uid))),
    getDocs(query(collection(db, 'study_posts'), where('owner_id', '==', uid))),
    getDocs(query(collection(db, 'achievements'), where('owner_id', '==', uid))),
    getDocs(query(collection(db, 'goals'), where('owner_id', '==', uid))),
    getDocs(query(collection(db, 'knowledge_nodes'), where('owner_id', '==', uid))),
    getDocs(query(collection(db, 'projects'), where('owner_id', '==', uid))),
    getDocs(query(collection(db, 'consents'), where('parent_id', '==', uid))),
    getDocs(query(collection(db, 'safety_cases'), where('owner_id', '==', uid))),
  ]);

  const serialize = (docs: typeof sessionsSnap.docs) =>
    docs.map((d) => ({
      id: d.id,
      ...d.data(),
    }));

  const exportPayload = {
    exported_at: new Date().toISOString(),
    compliance_notice: 'DPDP Act 2023 & COPPA 2025 Teen Data Export (raw uploads excluded per TTL/privacy)',
    profile: userSnap.exists() ? userSnap.data() : null,
    growth_stats: statsSnap.exists() ? statsSnap.data() : null,
    achievements: serialize(achievementsSnap.docs),
    study_sessions: serialize(sessionsSnap.docs),
    forked_goals: serialize(goalsSnap.docs),
    knowledge_nodes: nodesSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        concept_label: data.concept_label,
        domain: data.domain,
        summary: data.summary,
        mastery_score: data.mastery_score,
        connected_node_ids: data.connected_node_ids,
        last_verified_at: data.last_verified_at,
      };
    }),
    study_posts: serialize(postsSnap.docs),
    circle_projects: serialize(projectsSnap.docs),
    consent_audit_log: serialize(consentsSnap.docs),
    safety_cases: serialize(safetySnap.docs),
  };

  return JSON.stringify(exportPayload, null, 2);
}

export async function deleteAllTeenAndParentData(uid: string): Promise<void> {
  const ownerCollections = [
    'study_sessions',
    'study_posts',
    'achievements',
    'goals',
    'knowledge_nodes',
    'projects',
    'discover_progress',
    'discover_reactions',
  ];

  // Collect achievement hashes so verified_passports can be erased cleanly as well
  const achSnap = await getDocs(query(collection(db, 'achievements'), where('owner_id', '==', uid)));
  for (const d of achSnap.docs) {
    const hash = d.data().cryptographic_hash;
    if (typeof hash === 'string' && /^[a-f0-9]{64}$/.test(hash)) {
      try {
        await deleteDoc(doc(db, 'verified_passports', hash));
      } catch {
        // Ignore if not yet synced
      }
    }
  }

  for (const colName of ownerCollections) {
    const snap = await getDocs(query(collection(db, colName), where('owner_id', '==', uid)));
    for (const d of snap.docs) {
      await deleteDoc(doc(db, colName, d.id));
    }
  }

  try {
    await deleteDoc(doc(db, 'user_stats', uid));
  } catch {
    // Ignore if stats doc was not yet created
  }

  try {
    await deleteDoc(doc(db, 'linked_student_snapshots', uid));
  } catch {
    // Ignore if snapshot doc was not yet created
  }

  let existingIdName = '';
  let existingEmail = '';
  try {
    const userDocSnap = await getDoc(doc(db, 'users', uid));
    if (userDocSnap.exists()) {
      const u = userDocSnap.data();
      existingIdName = typeof u.id_name === 'string' ? u.id_name : '';
      existingEmail = typeof u.email === 'string' ? u.email.trim().toLowerCase() : '';
    }
  } catch {
    // Ignore
  }

  const linkSnap = await getDocs(query(collection(db, 'parent_links'), where('parent_id', '==', uid)));
  for (const d of linkSnap.docs) {
    await deleteDoc(doc(db, 'parent_links', d.id));
  }

  if (existingIdName) {
    try {
      await deleteDoc(doc(db, 'handles', existingIdName));
    } catch {
      // Ignore if not permitted for current demo role
    }
  }

  if (existingEmail && typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(existingEmail));
      const emailHash = Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      await deleteDoc(doc(db, 'email_directory', emailHash));
    } catch {
      // Ignore if absent
    }
  }

  await deleteDoc(doc(db, 'users', uid));
}

export async function getVerifiedPassportByHash(hash: string): Promise<VerifiedPassportDoc | null> {
  const clean = hash.trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(clean)) {
    return null;
  }
  const snap = await getDoc(doc(db, 'verified_passports', clean));
  if (!snap.exists()) return null;
  return snap.data() as VerifiedPassportDoc;
}

export async function syncAchievementsToVerifiedPassports(achievements: AchievementRecord[]): Promise<void> {
  await Promise.all(
    achievements.map((ach) =>
      upsertVerifiedPassport({
        cryptographic_hash: ach.cryptographic_hash,
        owner_id: ach.owner_id,
        title: ach.title,
        subject: ach.subject,
        verification_level: ach.verification_level,
        quiz_score: ach.quiz_score,
        recovery_used: ach.recovery_used,
        proof_artifact_svg: ach.proof_artifact_svg,
        issued_date: ach.issued_at
          ? ach.issued_at.toDate().toISOString().slice(0, 10)
          : new Date().toISOString().slice(0, 10),
        verified_at_date: ach.verified_at
          ? ach.verified_at.toDate().toISOString().slice(0, 10)
          : '',
      })
    )
  );
}
