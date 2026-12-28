import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  addDaysToDateKey,
  applyVerifiedEventToStatsRecord,
  defaultStatsRecord,
  pruneDailyActivity,
  reconcileMissingDays,
} from '../src/server/statsService.ts';

describe('Proof Streak, Rest Shields & Anti-Vanity Stats Invariants', () => {
  it('never inflates streaks on same-day or +1 day passive reconciliation', () => {
    const stats = defaultStatsRecord('teen_1');
    applyVerifiedEventToStatsRecord(stats, {
      todayKey: '2026-12-01',
      eventType: 'quiz',
      cleanEventId: 'quiz_1',
    });

    assert.equal(stats.current_proof_streak, 1);
    assert.equal(reconcileMissingDays(stats, '2026-12-01').changed, false);
    assert.equal(reconcileMissingDays(stats, '2026-12-02').changed, false);
    assert.equal(stats.current_proof_streak, 1);
    assert.equal(stats.total_days_committed, 1);
  });

  it('deduplicates repeated events and counts same-day actions once toward streak', () => {
    const stats = defaultStatsRecord('teen_1');

    const first = applyVerifiedEventToStatsRecord(stats, {
      todayKey: '2026-12-01',
      eventType: 'quiz',
      cleanEventId: 'ev_alpha',
      conceptsMasteredDelta: 3,
    });
    assert.equal(first.counted, true);

    // Duplicate event ID must be ignored completely
    const dup = applyVerifiedEventToStatsRecord(stats, {
      todayKey: '2026-12-01',
      eventType: 'quiz',
      cleanEventId: 'ev_alpha',
      conceptsMasteredDelta: 3,
    });
    assert.equal(dup.counted, false);
    assert.equal(stats.concepts_mastered_count, 3);

    // Second distinct verified action same day raises intensity without double-counting day streak
    const secondSameDay = applyVerifiedEventToStatsRecord(stats, {
      todayKey: '2026-12-01',
      eventType: 'live_oral',
      cleanEventId: 'ev_beta',
    });
    assert.equal(secondSameDay.counted, true);
    assert.equal(stats.current_proof_streak, 1);
    assert.equal(stats.total_days_committed, 1);
    assert.equal(stats.daily_activity['2026-12-01'].actions_count, 2);
    assert.equal(stats.daily_activity['2026-12-01'].intensity_level, 2);
  });

  it('awards 1 Rest Shield per 5 consecutive active days capped at 2 and protects missed days', () => {
    const stats = defaultStatsRecord('teen_1');
    let day = '2026-11-01';

    for (let i = 1; i <= 15; i += 1) {
      applyVerifiedEventToStatsRecord(stats, {
        todayKey: day,
        eventType: 'quiz',
        cleanEventId: `streak_day_${i}`,
      });
      day = addDaysToDateKey(day, 1);
    }

    assert.equal(stats.current_proof_streak, 15);
    assert.equal(stats.consecutive_active_days, 15);
    assert.equal(stats.rest_shields_available, 2, 'Rest shields must cap cleanly at 2');

    // Skip 2026-11-16 (missed 1 day), inspect 2026-11-17
    const reconciled = reconcileMissingDays(stats, '2026-11-17');
    assert.equal(reconciled.changed, true);
    assert.equal(stats.rest_shields_available, 1);
    assert.equal(stats.current_proof_streak, 15);
    assert.equal(stats.daily_activity['2026-11-16']?.status, 'shielded');
  });

  it('resets streak when unshielded days are missed and tracks Bounce-Back Recoveries', () => {
    const stats = defaultStatsRecord('teen_1');
    applyVerifiedEventToStatsRecord(stats, {
      todayKey: '2026-12-01',
      eventType: 'quiz',
      cleanEventId: 'ev_day1',
    });

    assert.equal(stats.rest_shields_available, 0);
    // Return on 2026-12-04 (missed Dec 2 and Dec 3 without shields) via recovery quiz
    applyVerifiedEventToStatsRecord(stats, {
      todayKey: '2026-12-04',
      eventType: 'quiz',
      cleanEventId: 'ev_recovery',
      recoveryVerified: true,
    });

    assert.equal(stats.current_proof_streak, 1);
    assert.equal(stats.total_days_committed, 2);
    assert.equal(stats.bounce_back_recoveries, 1);
    assert.equal(stats.category_counts.Resilience, 1);
  });

  it('prunes daily_activity history at the 375-day rolling window', () => {
    const daily: Record<string, { actions_count: number; intensity_level: number; status: 'active'; breakdown: Record<string, number> }> = {};
    let day = '2025-01-01';
    for (let i = 0; i < 400; i += 1) {
      daily[day] = { actions_count: 1, intensity_level: 1, status: 'active', breakdown: { quiz: 1 } };
      day = addDaysToDateKey(day, 1);
    }

    const pruned = pruneDailyActivity(daily);
    assert.equal(Object.keys(pruned).length, 375);
    assert.equal(pruned['2025-01-01'], undefined, 'Oldest keys should be pruned first');
  });
});
