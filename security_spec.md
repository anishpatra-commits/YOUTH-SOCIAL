# ProofCraft Sprint 1 — Firestore Security Specification

## 1. Data Invariants
1. **Strict Ownership**: Every document in `users`, `study_sessions`, `study_posts`, `achievements`, `parent_links`, and `safety_cases` is scoped to an authenticated, email-verified user (`request.auth.uid`). No cross-user reads or writes are permitted.
2. **Relational Integrity for Achievements**: An `Achievement` document cannot exist without a corresponding `study_sessions/{session_id}` document owned by `request.auth.uid` whose `mastery_state` is `'demonstrated'`.
3. **Verification State Machine & Terminal Locking**: An `Achievement` must be created with `verification_level == 'demonstrated'` and `verified_at == null`. It can only transition once to `verification_level == 'parent'` when a verified `parent_links` record exists for `request.auth.uid`, and once `'parent'`, it is permanently locked against further updates.
4. **Safety Shield Gate on Study Posts**: A `StudyPost` document can only be created with `safety_status == 'approved'` and must reference an existing `StudySession` owned by `request.auth.uid`.
5. **Immutable Audit Trail**: `safety_cases` documents can be created and read by their owner, and can never be updated or deleted.
6. **Temporal Integrity & Bounded Arrays**: All `created_at`, `issued_at`, `updated_at`, and `verified_at` timestamps must equal `request.time`. All arrays (`concept_tags`, `missed_tags`, `flagged_reasons`) are capped at `<= 10` items and checked for string element types.

## 2. The "Dirty Dozen" Adversarial Payloads (Expected: `PERMISSION_DENIED`)
1. **Unauthenticated Read/Write**: Reading `/study_sessions/sess_1` with `auth = null`.
2. **Unverified Email Write**: Creating `/users/uid_1` when `request.auth.token.email_verified == false`.
3. **Cross-User Ownership Spoof**: Creating `/study_sessions/sess_2` with `owner_id: "other_uid"` while signed in as `uid_1`.
4. **Shadow Field Injection**: Creating `/users/uid_1` with an extra ghost key `isAdmin: true`.
5. **ID Poisoning**: Creating `/study_sessions/invalid$id_with_1500_chars...` failing `isValidId()`.
6. **Privilege Escalation on Achievement Creation**: Creating `/achievements/ach_1` directly with `verification_level: "parent"` (skipping `'demonstrated'`).
7. **Orphaned Achievement Creation**: Creating `/achievements/ach_2` referencing a non-existent `session_id: "fake_session"`.
8. **Unmastered Achievement Creation**: Creating `/achievements/ach_3` referencing a session whose `mastery_state` is `'needs_recovery'`.
9. **Terminal State Bypass**: Updating `/achievements/ach_1` after `verification_level` is already `'parent'`.
10. **Unsafe Post Bypass**: Creating `/study_posts/post_1` with `safety_status: "held"` or `"pending"`.
11. **Audit Log Tampering**: Updating or deleting `/safety_cases/case_1`.
12. **Client Timestamp Forgery**: Creating `/study_sessions/sess_3` with a backdated `created_at` not equal to `request.time`.
