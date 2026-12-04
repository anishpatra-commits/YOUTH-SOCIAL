import { doc, onSnapshot, Timestamp } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';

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

export interface UserStatsDoc {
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
  created_at?: Timestamp | string;
  updated_at?: Timestamp | string;
}

export interface CircleMomentumDoc {
  circle_id: string;
  age_band: '14-15' | '16-17';
  week_key: string;
  weekly_verified_proofs: number;
  weekly_goal: number;
  updated_at?: Timestamp | string;
}

export function createEmptyUserStats(uid: string): UserStatsDoc {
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

export function subscribeToUserStats(
  uid: string,
  onData: (stats: UserStatsDoc) => void
): () => void {
  const ref = doc(db, 'user_stats', uid);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(createEmptyUserStats(uid));
        return;
      }
      const raw = snap.data() as Partial<UserStatsDoc>;
      const base = createEmptyUserStats(uid);
      onData({
        ...base,
        ...raw,
        daily_activity: raw.daily_activity ?? {},
        category_counts: {
          ...base.category_counts,
          ...(raw.category_counts ?? {}),
        },
        counted_event_ids: Array.isArray(raw.counted_event_ids) ? raw.counted_event_ids : [],
      });
    },
    (err) => handleFirestoreError(err, OperationType.GET, `user_stats/${uid}`)
  );
}

export function subscribeToCircleMomentum(
  circleId: string,
  onData: (momentum: CircleMomentumDoc | null) => void
): () => void {
  const ref = doc(db, 'circle_momentum', circleId);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(snap.data() as CircleMomentumDoc);
    },
    (err) => handleFirestoreError(err, OperationType.GET, `circle_momentum/${circleId}`)
  );
}

export async function reconcileUserStats(getIdToken: () => Promise<string>): Promise<UserStatsDoc | null> {
  try {
    const token = await getIdToken();
    const resp = await fetch('/api/stats/reconcile', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as { stats?: UserStatsDoc };
    return data.stats ?? null;
  } catch {
    return null;
  }
}

export async function syncPortfolioStats(getIdToken: () => Promise<string>): Promise<UserStatsDoc | null> {
  try {
    const token = await getIdToken();
    const resp = await fetch('/api/stats/sync-portfolio', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as { stats?: UserStatsDoc };
    return data.stats ?? null;
  } catch {
    return null;
  }
}

export async function notifyCoopSprintComplete(params: {
  getIdToken: () => Promise<string>;
  roomId: string;
  circleId: string;
}): Promise<{ counted: boolean; stats?: UserStatsDoc } | null> {
  try {
    const token = await params.getIdToken();
    const resp = await fetch('/api/stats/coop-sprint-complete', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        room_id: params.roomId,
        circle_id: params.circleId,
      }),
    });
    if (!resp.ok) return null;
    return (await resp.json()) as { counted: boolean; stats?: UserStatsDoc };
  } catch {
    return null;
  }
}

export async function notifyParentVerifiedStat(params: {
  getIdToken: () => Promise<string>;
  achievementId: string;
  teenUid?: string;
}): Promise<{ counted: boolean; stats?: UserStatsDoc } | null> {
  try {
    const token = await params.getIdToken();
    const resp = await fetch('/api/stats/parent-verified', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        achievement_id: params.achievementId,
        ...(params.teenUid ? { teen_uid: params.teenUid } : {}),
      }),
    });
    if (!resp.ok) return null;
    return (await resp.json()) as { counted: boolean; stats?: UserStatsDoc };
  } catch {
    return null;
  }
}
