import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface FirebaseClientConfig {
  projectId?: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseConfig(): FirebaseClientConfig {
  const configPath = path.resolve(__dirname, '../../firebase-applet-config.json');
  if (!fs.existsSync(configPath)) return {};
  try {
    return JSON.parse(fs.readFileSync(configPath, 'utf8')) as FirebaseClientConfig;
  } catch {
    return {};
  }
}

const fbConfig = loadFirebaseConfig();

function getFirestoreBaseUrl(): string {
  const projectId = fbConfig.projectId || 'ambient-zone-xf38q';
  const databaseId = fbConfig.firestoreDatabaseId || '(default)';
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents`;
}

function getFirestoreDocResourceName(collectionName: string, docId: string): string {
  const projectId = fbConfig.projectId || 'ambient-zone-xf38q';
  const databaseId = fbConfig.firestoreDatabaseId || '(default)';
  return `projects/${projectId}/databases/${databaseId}/documents/${collectionName}/${docId}`;
}

export type ProofEventType = 'quiz' | 'live_oral' | 'coop_sprint' | 'parent_verified';

export interface DailyActivityEntry {
  actions_count: number;
  intensity_level: number;
  status: 'active' | 'shielded';
  breakdown: Record<string, number>;
}

export interface CategoryCounts {
  Learning: number;
  Creation: number;
  Practice: number;
  Resilience: number;
  Exploration: number;
}

export interface UserStatsRecord {
  uid: string;
  owner_id: string;
  current_proof_streak: number;
  best_proof_streak: number;
  total_days_committed: number;
  consecutive_active_days: number;
  rest_shields_available: number;
  concepts_mastered_count: number;
  bounce_back_recoveries: number;
  coop_sprints_completed: number;
  projects_shipped: number;
  total_ripples: number;
  last_active_date: string;
  daily_activity: Record<string, DailyActivityEntry>;
  category_counts: CategoryCounts;
  counted_event_ids: string[];
  created_at?: string;
  updated_at?: string;
}

type FirestoreValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { nullValue: null }
  | { timestampValue: string }
  | { arrayValue: { values?: FirestoreValue[] } }
  | { mapValue: { fields?: Record<string, FirestoreValue> } };

interface FirestoreDocument {
  name?: string;
  fields?: Record<string, FirestoreValue>;
}

function decodeFirestoreValue(val: FirestoreValue | undefined): unknown {
  if (!val) return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return val.booleanValue;
  if ('nullValue' in val) return null;
  if ('timestampValue' in val) return val.timestampValue;
  if ('arrayValue' in val) {
    return (val.arrayValue.values ?? []).map((item) => decodeFirestoreValue(item));
  }
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    const fields = val.mapValue.fields ?? {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

function decodeDocFields(doc: FirestoreDocument | null): Record<string, unknown> | null {
  if (!doc?.fields) return null;
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(doc.fields)) {
    result[key] = decodeFirestoreValue(value);
  }
  return result;
}

function encodeFirestoreValue(val: unknown): FirestoreValue {
  if (val === null || val === undefined) {
    return { nullValue: null };
  }
  if (typeof val === 'string') {
    return { stringValue: val };
  }
  if (typeof val === 'boolean') {
    return { booleanValue: val };
  }
  if (typeof val === 'number') {
    if (Number.isInteger(val)) {
      return { integerValue: String(val) };
    }
    return { doubleValue: val };
  }
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map((item) => encodeFirestoreValue(item)) } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, FirestoreValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) {
        fields[k] = encodeFirestoreValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

async function firestoreGetDoc(
  idToken: string,
  collectionName: string,
  docId: string
): Promise<Record<string, unknown> | null> {
  const url = `${getFirestoreBaseUrl()}/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`;
  const resp = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  });
  if (resp.status === 404) return null;
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Firestore read error (${collectionName}/${docId}): ${resp.status} ${errText}`);
  }
  const doc = (await resp.json()) as FirestoreDocument;
  return decodeDocFields(doc);
}

async function firestoreRunOwnerQuery(
  idToken: string,
  collectionId: string,
  ownerField: string,
  uid: string
): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
  const url = `${getFirestoreBaseUrl()}:runQuery`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId }],
        where: {
          fieldFilter: {
            field: { fieldPath: ownerField },
            op: 'EQUAL',
            value: { stringValue: uid },
          },
        },
        limit: 500,
      },
    }),
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Firestore query error (${collectionId}): ${resp.status} ${errText}`);
  }
  const rows = (await resp.json()) as Array<{ document?: FirestoreDocument }>;
  const results: Array<{ id: string; data: Record<string, unknown> }> = [];
  for (const row of rows) {
    if (!row.document?.fields || !row.document.name) continue;
    const id = row.document.name.split('/').pop() || '';
    const data = decodeDocFields(row.document);
    if (id && data) {
      results.push({ id, data });
    }
  }
  return results;
}

async function firestoreCommitWrite(params: {
  idToken: string;
  collectionName: string;
  docId: string;
  fields: Record<string, FirestoreValue>;
  isCreate: boolean;
  setCreatedServerTime: boolean;
}): Promise<void> {
  const url = `${getFirestoreBaseUrl()}:commit`;
  const updateTransforms: Array<{ fieldPath: string; setToServerValue: 'REQUEST_TIME' }> = [
    { fieldPath: 'updated_at', setToServerValue: 'REQUEST_TIME' },
  ];
  if (params.setCreatedServerTime) {
    updateTransforms.push({ fieldPath: 'created_at', setToServerValue: 'REQUEST_TIME' });
  }

  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      writes: [
        {
          update: {
            name: getFirestoreDocResourceName(params.collectionName, params.docId),
            fields: params.fields,
          },
          updateTransforms,
          currentDocument: { exists: !params.isCreate },
        },
      ],
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Firestore commit error (${params.collectionName}/${params.docId}): ${resp.status} ${errText}`);
  }
}

export function getUtcDateKey(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function getIsoWeekKey(date: Date = new Date()): string {
  const temp = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = temp.getUTCDay() || 7;
  temp.setUTCDate(temp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(temp.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((temp.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${temp.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function parseUtcDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

export function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const dt = parseUtcDateKey(dateKey);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return getUtcDateKey(dt);
}

export function diffDaysBetweenKeys(earlierKey: string, laterKey: string): number {
  const a = parseUtcDateKey(earlierKey).getTime();
  const b = parseUtcDateKey(laterKey).getTime();
  return Math.round((b - a) / 86_400_000);
}

export function computeIntensityLevel(actionsCount: number): number {
  if (actionsCount <= 0) return 0;
  if (actionsCount === 1) return 1;
  if (actionsCount === 2) return 2;
  if (actionsCount === 3) return 3;
  return 4;
}

export function defaultStatsRecord(uid: string): UserStatsRecord {
  return {
    uid,
    owner_id: uid,
    current_proof_streak: 0,
    best_proof_streak: 0,
    total_days_committed: 0,
    consecutive_active_days: 0,
    rest_shields_available: 0,
    concepts_mastered_count: 0,
    bounce_back_recoveries: 0,
    coop_sprints_completed: 0,
    projects_shipped: 0,
    total_ripples: 0,
    last_active_date: '',
    daily_activity: {},
    category_counts: {
      Learning: 0,
      Creation: 0,
      Practice: 0,
      Resilience: 0,
      Exploration: 0,
    },
    counted_event_ids: [],
  };
}

export function parseUserStatsDoc(uid: string, raw: Record<string, unknown> | null): UserStatsRecord {
  if (!raw) return defaultStatsRecord(uid);
  const rawDaily =
    typeof raw.daily_activity === 'object' && raw.daily_activity !== null
      ? (raw.daily_activity as Record<string, unknown>)
      : {};

  const daily_activity: Record<string, DailyActivityEntry> = {};
  for (const [dateKey, entry] of Object.entries(rawDaily)) {
    if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(dateKey)) continue;
    if (typeof entry !== 'object' || entry === null) continue;
    const e = entry as Record<string, unknown>;
    const rawBreakdown =
      typeof e.breakdown === 'object' && e.breakdown !== null
        ? (e.breakdown as Record<string, unknown>)
        : {};
    const breakdown: Record<string, number> = {};
    for (const [bk, bv] of Object.entries(rawBreakdown)) {
      if (typeof bv === 'number' && Number.isFinite(bv) && bv >= 0) {
        breakdown[bk] = Math.round(bv);
      }
    }
    daily_activity[dateKey] = {
      actions_count: Math.max(0, Math.round(Number(e.actions_count) || 0)),
      intensity_level: Math.max(0, Math.min(4, Math.round(Number(e.intensity_level) || 0))),
      status: e.status === 'shielded' ? 'shielded' : 'active',
      breakdown,
    };
  }

  const rawCats =
    typeof raw.category_counts === 'object' && raw.category_counts !== null
      ? (raw.category_counts as Record<string, unknown>)
      : {};

  return {
    uid,
    owner_id: uid,
    current_proof_streak: Math.max(0, Math.round(Number(raw.current_proof_streak) || 0)),
    best_proof_streak: Math.max(0, Math.round(Number(raw.best_proof_streak) || 0)),
    total_days_committed: Math.max(0, Math.round(Number(raw.total_days_committed) || 0)),
    consecutive_active_days: Math.max(0, Math.round(Number(raw.consecutive_active_days) || 0)),
    rest_shields_available: Math.max(0, Math.min(2, Math.round(Number(raw.rest_shields_available) || 0))),
    concepts_mastered_count: Math.max(0, Math.round(Number(raw.concepts_mastered_count) || 0)),
    bounce_back_recoveries: Math.max(0, Math.round(Number(raw.bounce_back_recoveries) || 0)),
    coop_sprints_completed: Math.max(0, Math.round(Number(raw.coop_sprints_completed) || 0)),
    projects_shipped: Math.max(0, Math.round(Number(raw.projects_shipped) || 0)),
    total_ripples: Math.max(0, Math.round(Number(raw.total_ripples) || 0)),
    last_active_date: typeof raw.last_active_date === 'string' ? raw.last_active_date : '',
    daily_activity,
    category_counts: {
      Learning: Math.max(0, Math.round(Number(rawCats.Learning) || 0)),
      Creation: Math.max(0, Math.round(Number(rawCats.Creation) || 0)),
      Practice: Math.max(0, Math.round(Number(rawCats.Practice) || 0)),
      Resilience: Math.max(0, Math.round(Number(rawCats.Resilience) || 0)),
      Exploration: Math.max(0, Math.round(Number(rawCats.Exploration) || 0)),
    },
    counted_event_ids: Array.isArray(raw.counted_event_ids)
      ? raw.counted_event_ids.filter((id): id is string => typeof id === 'string').slice(-100)
      : [],
    created_at: typeof raw.created_at === 'string' ? raw.created_at : undefined,
    updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : undefined,
  };
}

export function pruneDailyActivity(
  daily: Record<string, DailyActivityEntry>
): Record<string, DailyActivityEntry> {
  const keys = Object.keys(daily).sort();
  if (keys.length <= 375) return daily;
  const keepKeys = keys.slice(keys.length - 375);
  const next: Record<string, DailyActivityEntry> = {};
  for (const k of keepKeys) {
    next[k] = daily[k];
  }
  return next;
}

export function reconcileMissingDays(stats: UserStatsRecord, todayKey: string): { changed: boolean } {
  if (!stats.last_active_date || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(stats.last_active_date)) {
    return { changed: false };
  }

  const gap = diffDaysBetweenKeys(stats.last_active_date, todayKey);
  if (gap <= 1) {
    return { changed: false };
  }

  const missedDays = gap - 1;
  if (stats.current_proof_streak > 0 && stats.rest_shields_available >= missedDays) {
    for (let i = 1; i <= missedDays; i += 1) {
      const missedKey = addDaysToDateKey(stats.last_active_date, i);
      if (!stats.daily_activity[missedKey]) {
        stats.daily_activity[missedKey] = {
          actions_count: 0,
          intensity_level: 1,
          status: 'shielded',
          breakdown: {},
        };
      }
    }
    stats.rest_shields_available = Math.max(0, stats.rest_shields_available - missedDays);
    stats.last_active_date = addDaysToDateKey(todayKey, -1);
    stats.daily_activity = pruneDailyActivity(stats.daily_activity);
    return { changed: true };
  }

  if (stats.current_proof_streak !== 0 || stats.consecutive_active_days !== 0) {
    stats.current_proof_streak = 0;
    stats.consecutive_active_days = 0;
    return { changed: true };
  }

  return { changed: false };
}

function encodeUserStatsFields(
  stats: UserStatsRecord,
  existingCreatedAt?: string
): Record<string, FirestoreValue> {
  const fields: Record<string, FirestoreValue> = {
    uid: encodeFirestoreValue(stats.uid),
    owner_id: encodeFirestoreValue(stats.owner_id),
    current_proof_streak: encodeFirestoreValue(stats.current_proof_streak),
    best_proof_streak: encodeFirestoreValue(stats.best_proof_streak),
    total_days_committed: encodeFirestoreValue(stats.total_days_committed),
    consecutive_active_days: encodeFirestoreValue(stats.consecutive_active_days),
    rest_shields_available: encodeFirestoreValue(stats.rest_shields_available),
    concepts_mastered_count: encodeFirestoreValue(stats.concepts_mastered_count),
    bounce_back_recoveries: encodeFirestoreValue(stats.bounce_back_recoveries),
    coop_sprints_completed: encodeFirestoreValue(stats.coop_sprints_completed),
    projects_shipped: encodeFirestoreValue(stats.projects_shipped),
    total_ripples: encodeFirestoreValue(stats.total_ripples),
    last_active_date: encodeFirestoreValue(stats.last_active_date),
    daily_activity: encodeFirestoreValue(stats.daily_activity),
    category_counts: encodeFirestoreValue(stats.category_counts),
    counted_event_ids: encodeFirestoreValue(stats.counted_event_ids.slice(-100)),
  };

  if (existingCreatedAt) {
    fields.created_at = { timestampValue: existingCreatedAt };
  }

  return fields;
}

async function computePortfolioSnapshot(idToken: string, uid: string): Promise<{
  conceptsCount: number;
  projectsShipped: number;
  totalRipples: number;
  goalsCount: number;
  ageBand: '14-15' | '16-17';
}> {
  const [userRaw, nodes, projects, goals] = await Promise.all([
    firestoreGetDoc(idToken, 'users', uid).catch(() => null),
    firestoreRunOwnerQuery(idToken, 'knowledge_nodes', 'owner_id', uid).catch(() => []),
    firestoreRunOwnerQuery(idToken, 'projects', 'owner_id', uid).catch(() => []),
    firestoreRunOwnerQuery(idToken, 'goals', 'owner_id', uid).catch(() => []),
  ]);

  const approvedUserProjects = projects.filter(
    (p) => !p.id.startsWith('seed_') && p.data.moderation_state === 'approved'
  );
  const projectRipples = projects.reduce(
    (sum, p) => sum + Math.max(0, Math.round(Number(p.data.ripple_count) || 0)),
    0
  );

  const ageBand = userRaw?.age_band === '16-17' ? '16-17' : '14-15';

  return {
    conceptsCount: nodes.length,
    projectsShipped: approvedUserProjects.length,
    totalRipples: projectRipples,
    goalsCount: goals.length,
    ageBand,
  };
}

async function incrementCircleMomentum(params: {
  idToken: string;
  circleId: string;
  ageBand: '14-15' | '16-17';
}): Promise<void> {
  const weekKey = getIsoWeekKey();
  const existing = await firestoreGetDoc(params.idToken, 'circle_momentum', params.circleId).catch(
    () => null
  );

  const isCreate = !existing;
  const currentWeek = typeof existing?.week_key === 'string' ? existing.week_key : '';
  const currentProofs = Math.max(0, Math.round(Number(existing?.weekly_verified_proofs) || 0));
  const nextProofs = currentWeek === weekKey ? currentProofs + 1 : 1;
  const weeklyGoal = Math.max(10, Math.round(Number(existing?.weekly_goal) || 25));

  const fields: Record<string, FirestoreValue> = {
    circle_id: encodeFirestoreValue(params.circleId),
    age_band: encodeFirestoreValue(params.ageBand),
    week_key: encodeFirestoreValue(weekKey),
    weekly_verified_proofs: encodeFirestoreValue(nextProofs),
    weekly_goal: encodeFirestoreValue(weeklyGoal),
  };

  await firestoreCommitWrite({
    idToken: params.idToken,
    collectionName: 'circle_momentum',
    docId: params.circleId,
    fields,
    isCreate,
    setCreatedServerTime: false,
  });
}

export async function reconcileAndGetUserStats(params: {
  idToken: string;
  uid: string;
}): Promise<UserStatsRecord> {
  const raw = await firestoreGetDoc(params.idToken, 'user_stats', params.uid);
  const isCreate = !raw;
  const stats = parseUserStatsDoc(params.uid, raw);
  const todayKey = getUtcDateKey();

  const { changed } = reconcileMissingDays(stats, todayKey);
  const portfolio = await computePortfolioSnapshot(params.idToken, params.uid);

  const portfolioChanged =
    stats.concepts_mastered_count !== portfolio.conceptsCount ||
    stats.projects_shipped !== portfolio.projectsShipped ||
    stats.total_ripples !== portfolio.totalRipples ||
    stats.category_counts.Exploration < portfolio.goalsCount;

  stats.concepts_mastered_count = Math.max(stats.concepts_mastered_count, portfolio.conceptsCount);
  stats.projects_shipped = portfolio.projectsShipped;
  stats.total_ripples = Math.max(stats.total_ripples, portfolio.totalRipples);
  stats.category_counts.Exploration = Math.max(
    stats.category_counts.Exploration,
    portfolio.goalsCount
  );

  if (isCreate || changed || portfolioChanged) {
    await firestoreCommitWrite({
      idToken: params.idToken,
      collectionName: 'user_stats',
      docId: params.uid,
      fields: encodeUserStatsFields(stats, stats.created_at),
      isCreate,
      setCreatedServerTime: isCreate,
    });
  }

  return stats;
}

export async function syncUserPortfolioStats(params: {
  idToken: string;
  uid: string;
}): Promise<UserStatsRecord> {
  const raw = await firestoreGetDoc(params.idToken, 'user_stats', params.uid);
  const isCreate = !raw;
  const stats = parseUserStatsDoc(params.uid, raw);
  const portfolio = await computePortfolioSnapshot(params.idToken, params.uid);

  stats.concepts_mastered_count = Math.max(stats.concepts_mastered_count, portfolio.conceptsCount);
  stats.projects_shipped = portfolio.projectsShipped;
  stats.total_ripples = Math.max(stats.total_ripples, portfolio.totalRipples);
  stats.category_counts.Exploration = Math.max(
    stats.category_counts.Exploration,
    portfolio.goalsCount
  );
  stats.category_counts.Creation = Math.max(
    stats.category_counts.Creation,
    portfolio.projectsShipped
  );

  await firestoreCommitWrite({
    idToken: params.idToken,
    collectionName: 'user_stats',
    docId: params.uid,
    fields: encodeUserStatsFields(stats, stats.created_at),
    isCreate,
    setCreatedServerTime: isCreate,
  });

  return stats;
}

/**
 * Applies a single verified learning/trust event onto a UserStatsRecord
 * without mutating anything if cleanEventId has already been counted.
 */
export function applyVerifiedEventToStatsRecord(
  stats: UserStatsRecord,
  params: {
    todayKey: string;
    eventType: ProofEventType;
    cleanEventId: string;
    recoveryVerified?: boolean;
    conceptsMasteredDelta?: number;
  }
): { counted: boolean } {
  if (stats.counted_event_ids.includes(params.cleanEventId)) {
    return { counted: false };
  }

  // Reconcile any missed days before applying today's verified event
  reconcileMissingDays(stats, params.todayKey);

  const existingToday = stats.daily_activity[params.todayKey];
  const wasAlreadyActiveToday = existingToday?.status === 'active' && existingToday.actions_count > 0;

  if (!wasAlreadyActiveToday) {
    stats.current_proof_streak += 1;
    stats.total_days_committed += 1;
    stats.consecutive_active_days += 1;
    stats.best_proof_streak = Math.max(stats.best_proof_streak, stats.current_proof_streak);

    if (stats.consecutive_active_days > 0 && stats.consecutive_active_days % 5 === 0) {
      stats.rest_shields_available = Math.min(2, stats.rest_shields_available + 1);
    }
  }

  const prevBreakdown = existingToday?.breakdown ?? {};
  const nextActionsCount = (existingToday?.actions_count ?? 0) + 1;
  const nextBreakdown: Record<string, number> = {
    ...prevBreakdown,
    [params.eventType]: (prevBreakdown[params.eventType] ?? 0) + 1,
  };

  stats.daily_activity[params.todayKey] = {
    actions_count: nextActionsCount,
    intensity_level: computeIntensityLevel(nextActionsCount),
    status: 'active',
    breakdown: nextBreakdown,
  };
  stats.daily_activity = pruneDailyActivity(stats.daily_activity);
  stats.last_active_date = params.todayKey;

  if (params.eventType === 'quiz') {
    stats.category_counts.Learning += 1;
    if (params.recoveryVerified) {
      stats.bounce_back_recoveries += 1;
      stats.category_counts.Resilience += 1;
    }
  } else if (params.eventType === 'live_oral') {
    stats.category_counts.Learning += 1;
    stats.category_counts.Practice += 1;
  } else if (params.eventType === 'coop_sprint') {
    stats.coop_sprints_completed += 1;
    stats.category_counts.Practice += 1;
  } else if (params.eventType === 'parent_verified') {
    stats.category_counts.Creation += 1;
  }

  if (params.conceptsMasteredDelta && params.conceptsMasteredDelta > 0) {
    stats.concepts_mastered_count += Math.min(10, Math.round(params.conceptsMasteredDelta));
  }

  stats.counted_event_ids = [...stats.counted_event_ids, params.cleanEventId].slice(-100);
  return { counted: true };
}

export async function recordVerifiedProofEvent(params: {
  idToken: string;
  uid: string;
  teenUid?: string;
  eventType: ProofEventType;
  eventId: string;
  isRecovery?: boolean;
  sessionId?: string;
  achievementId?: string;
  coopRoomId?: string;
  circleId?: string;
  conceptsMasteredDelta?: number;
}): Promise<{ stats: UserStatsRecord; counted: boolean; recoveryVerified: boolean }> {
  let cleanEventId = params.eventId.replace(/[^a-zA-Z0-9_:-]/g, '_').slice(0, 100);
  const targetStatsUid =
    params.eventType === 'parent_verified' && params.teenUid && params.teenUid !== params.uid
      ? params.teenUid
      : params.uid;

  const raw = await firestoreGetDoc(params.idToken, 'user_stats', targetStatsUid);
  const isCreate = !raw;
  const stats = parseUserStatsDoc(targetStatsUid, raw);
  const todayKey = getUtcDateKey();

  let derivedCircleId = params.circleId;

  if (params.eventType === 'coop_sprint') {
    if (!params.coopRoomId) {
      throw new Error('BAD_REQUEST: Missing coop_room_id for Co-Op sprint verification.');
    }
    const roomDoc = await firestoreGetDoc(params.idToken, 'coop_rooms', params.coopRoomId);
    if (!roomDoc) {
      throw new Error('FORBIDDEN: Co-Op Focus Room does not exist.');
    }
    const participants = Array.isArray(roomDoc.active_participants)
      ? (roomDoc.active_participants as Array<{ uid?: string }>)
      : [];
    if (!participants.some((p) => p.uid === params.uid)) {
      throw new Error('FORBIDDEN: You must be an active participant in the Co-Op room.');
    }
    const timerEndIso = typeof roomDoc.timer_end === 'string' ? roomDoc.timer_end : '';
    const timerEndMs = timerEndIso ? Date.parse(timerEndIso) : 0;
    if (!timerEndMs || timerEndMs > Date.now() + 10_000) {
      throw new Error('PRECONDITION_FAILED: Co-Op 25-minute timer has not finished yet.');
    }
    if (typeof roomDoc.circle_id === 'string' && roomDoc.circle_id) {
      derivedCircleId = roomDoc.circle_id;
    }
    cleanEventId = `coop_${params.coopRoomId}_${Math.floor(timerEndMs / 1000)}`.slice(0, 100);
  }

  if (stats.counted_event_ids.includes(cleanEventId)) {
    return { stats, counted: false, recoveryVerified: false };
  }

  // Server-side verification checks for sensitive event types
  let recoveryVerified = false;
  if (params.eventType === 'quiz' && params.isRecovery && params.sessionId) {
    const sessionDoc = await firestoreGetDoc(params.idToken, 'study_sessions', params.sessionId).catch(
      () => null
    );
    if (sessionDoc?.owner_id === params.uid && sessionDoc?.mastery_state === 'needs_recovery') {
      recoveryVerified = true;
    }
  }

  if (params.eventType === 'parent_verified') {
    if (!params.achievementId) {
      throw new Error('BAD_REQUEST: Missing achievement_id for parent verification.');
    }
    const linkIdToCheck =
      targetStatsUid === params.uid ? `${params.uid}_family` : `${params.uid}_${targetStatsUid}`;
    const [userDoc, linkDoc, achDoc] = await Promise.all([
      firestoreGetDoc(params.idToken, 'users', params.uid),
      firestoreGetDoc(params.idToken, 'parent_links', linkIdToCheck),
      firestoreGetDoc(params.idToken, 'achievements', params.achievementId),
    ]);

    const isParentAccountOrDemo =
      userDoc?.role === 'parent' || userDoc?.active_demo_role === 'parent';
    if (!isParentAccountOrDemo) {
      throw new Error('FORBIDDEN: Only a Parent / Guardian can record parent-verified milestones.');
    }
    if (linkDoc?.relationship_status !== 'verified') {
      throw new Error('FORBIDDEN: Verified parent-teen link is required.');
    }
    if (!achDoc || achDoc.owner_id !== targetStatsUid || achDoc.verification_level !== 'parent') {
      throw new Error('PRECONDITION_FAILED: Achievement is not yet parent-verified.');
    }
  }

  applyVerifiedEventToStatsRecord(stats, {
    todayKey,
    eventType: params.eventType,
    cleanEventId,
    recoveryVerified,
    conceptsMasteredDelta: params.conceptsMasteredDelta,
  });

  const portfolio =
    targetStatsUid === params.uid
      ? await computePortfolioSnapshot(params.idToken, targetStatsUid)
      : {
          conceptsCount: stats.concepts_mastered_count,
          projectsShipped: stats.projects_shipped,
          totalRipples: stats.total_ripples,
          goalsCount: stats.category_counts.Exploration,
          ageBand: '14-15' as const,
        };
  stats.concepts_mastered_count = Math.max(stats.concepts_mastered_count, portfolio.conceptsCount);
  stats.projects_shipped = portfolio.projectsShipped;
  stats.total_ripples = Math.max(stats.total_ripples, portfolio.totalRipples);
  stats.category_counts.Exploration = Math.max(
    stats.category_counts.Exploration,
    portfolio.goalsCount
  );

  await firestoreCommitWrite({
    idToken: params.idToken,
    collectionName: 'user_stats',
    docId: targetStatsUid,
    fields: encodeUserStatsFields(stats, stats.created_at),
    isCreate,
    setCreatedServerTime: isCreate,
  });

  // Update collective weekly Circle Momentum (no individual rankings or UIDs)
  const targetCircleId =
    derivedCircleId ||
    (portfolio.ageBand === '16-17' ? 'circle_16_17_stem' : 'circle_14_15_builders');
  await incrementCircleMomentum({
    idToken: params.idToken,
    circleId: targetCircleId,
    ageBand: portfolio.ageBand,
  }).catch(() => undefined);

  return { stats, counted: true, recoveryVerified };
}
