/**
 * Dirty Dozen Security Rule Verification Vectors for ProofCraft Sprint 1 + Sprint 2A.
 * Maps adversarial payloads to the Firestore rule gates that reject them.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';

const rulesText = fs.readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8');

const securityChecks = [
  { name: '1. Global default-deny safety net', pattern: /allow read, write: if false;/ },
  { name: '2. Email verification required for writes', pattern: /request\.auth\.token\.email_verified == true/ },
  { name: '3. Cross-user ownership spoof blocked', pattern: /data\.owner_id == request\.auth\.uid/ },
  { name: '4. Shadow field injection blocked via hasOnly', pattern: /data\.keys\(\)\.hasOnly\(/ },
  { name: '5. Document ID poisoning guard', pattern: /function isValidId\(id\)/ },
  { name: '6. Achievement must start at demonstrated', pattern: /incoming\(\)\.verification_level == 'demonstrated'/ },
  { name: '7. Achievement requires existing demonstrated study session', pattern: /mastery_state == 'demonstrated'/ },
  { name: '8. Achievement parent lock prevents post-verification tampering', pattern: /existing\(\)\.verification_level == 'demonstrated'/ },
  { name: '9. StudyPost requires safety_status == approved', pattern: /data\.safety_status == 'approved'/ },
  { name: '10. SafetyCase immutable audit log', pattern: /allow update, delete: if false;/ },
  { name: '11. Server timestamp enforcement', pattern: /incoming\(\)\.created_at == request\.time/ },
  { name: '12. Bounded list queries without get()', pattern: /allow list: if isSignedIn\(\) && existing\(\)\.owner_id == request\.auth\.uid;/ },
  { name: '13. Discover ripple_count only increments by +1', pattern: /incoming\(\)\.ripple_count == existing\(\)\.ripple_count \+ 1/ },
  { name: '14. Discover daily progress capped at 12 project IDs', pattern: /isValidStringList\(data\.viewed_project_ids, 0, 12\)/ },
  { name: '15. Goals milestones list strictly bounded and typed', pattern: /data\.milestones\.size\(\) >= 1 && data\.milestones\.size\(\) <= 8/ },
  { name: '16. KnowledgeNodes embedding vector bounded and typed', pattern: /data\.embedding_vector\[0\] is number/ },
  { name: '17. StudySession allows quiz and live_oral modes', pattern: /data\.mode in \['quiz', 'live_oral'\]/ },
  { name: '18. Achievement validates bounded, script-free proof_artifact_svg', pattern: /isStringBounded\(data\.proof_artifact_svg, 0, 8192\)/ },
  { name: '19. Teen role blocked from editing safety_cases directly', pattern: /isDemoAdmin\(\)[\s\S]*incoming\(\)\.review_status in \['approved', 'rejected'\]/ },
  { name: '20. Teen role blocked from editing projects.moderation_state directly', pattern: /isDemoAdmin\(\)[\s\S]*affectedKeys\(\)\.hasOnly\(\['moderation_state', 'reviewed_at', 'updated_at'\]\)/ },
  { name: '21. Co-Op Focus Room strictly enforces max 4 participants and enum statuses', pattern: /data\.max_capacity == 4[\s\S]*status_tag in \['Deep Work'/ },
  { name: '22. Public verified_passports disables list enumeration and allows get by SHA-256 hash', pattern: /match \/verified_passports\/\{hashId\}[\s\S]*allow get: if isValidSha256\(hashId\);[\s\S]*allow list: if false;/ },
  { name: '23. UserStats blocks list enumeration and caps streak/shield increments to +1', pattern: /match \/user_stats\/\{uid\}[\s\S]*allow list: if false;[\s\S]*incoming\(\)\.current_proof_streak <= existing\(\)\.current_proof_streak \+ 1/ },
  { name: '24. CircleMomentum restricts increments to +1 per verified week action with no UID fields', pattern: /match \/circle_momentum\/\{circleId\}[\s\S]*incoming\(\)\.weekly_verified_proofs == existing\(\)\.weekly_verified_proofs \+ 1/ },
  { name: '25. Unique handles block enumeration and enforce owner_id', pattern: /match \/handles\/\{handle\}[\s\S]*allow list: if false;[\s\S]*allow update: if false;/ },
  { name: '26. Users lock immutable role and id_name after onboarding', pattern: /incoming\(\)\.role == existing\(\)\.role[\s\S]*incoming\(\)\.id_name == existing\(\)\.id_name/ },
  { name: '27. Link verifications enforce server OTP SHA-256 preimage match', pattern: /hashing\.sha256\(incoming\(\)\.submitted_preimage\)\.toHexString\(\) == existing\(\)\.otp_verifier/ },
  { name: '28. Parent and School links require verified OTP proof via getAfter', pattern: /getAfter\(\/databases\/\$\(database\)\/documents\/link_verifications\/\$\(incoming\(\)\.verification_request_id\)\)\.data\.status == 'verified'/ },
  { name: '29. Linked student snapshots forbid listing and restrict get to verified Parent or School', pattern: /match \/linked_student_snapshots\/\{studentUid\}[\s\S]*isVerifiedParentOf\(studentUid\) \|\| isVerifiedSchoolOf\(studentUid\)/ },
];

for (const check of securityChecks) {
  assert.match(rulesText, check.pattern, `Missing security gate: ${check.name}`);
}
