import { useEffect, useState } from 'react';
import { Award, BookOpen, CheckCircle2, ShieldCheck } from 'lucide-react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { AchievementRecord, StudyPostRecord } from '../lib/studyStorage';

export function TeenAchievementsPanel() {
  const { user } = useAuth();
  const [achievements, setAchievements] = useState<AchievementRecord[]>([]);
  const [posts, setPosts] = useState<StudyPostRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;

    const achQuery = query(
      collection(db, 'achievements'),
      where('owner_id', '==', user.uid)
    );
    const postsQuery = query(
      collection(db, 'study_posts'),
      where('owner_id', '==', user.uid)
    );

    const unsubAch = onSnapshot(
      achQuery,
      (snap) => {
        const items = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<AchievementRecord, 'id'>) }))
          .sort((a, b) => (b.issued_at?.toMillis() ?? 0) - (a.issued_at?.toMillis() ?? 0));
        setAchievements(items);
        setLoading(false);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'achievements')
    );

    const unsubPosts = onSnapshot(
      postsQuery,
      (snap) => {
        const items = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<StudyPostRecord, 'id'>) }))
          .sort((a, b) => (b.created_at?.toMillis() ?? 0) - (a.created_at?.toMillis() ?? 0));
        setPosts(items);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'study_posts')
    );

    return () => {
      unsubAch();
      unsubPosts();
    };
  }, [user]);

  const demonstratedCount = achievements.filter(
    (a) => a.verification_level === 'demonstrated'
  ).length;
  const parentVerifiedCount = achievements.filter(
    (a) => a.verification_level === 'parent'
  ).length;

  return (
    <div className="space-y-8">
      {/* Compact Verification Ladder Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs text-slate-500">AI-Demonstrated Badges</p>
          <p className="mt-1.5 text-2xl font-semibold text-[#0E6B76] tabular-nums">
            {demonstratedCount}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Awaiting 1-click parent verification
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs text-slate-500">Parent-Verified Milestones</p>
          <p className="mt-1.5 text-2xl font-semibold text-amber-700 tabular-nums">
            {parentVerifiedCount}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Confirmed by your linked parent
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs text-slate-500">Safe Study Reflections</p>
          <p className="mt-1.5 text-2xl font-semibold text-emerald-700 tabular-nums">
            {posts.length}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Cleared by Decisions API Safety Shield
          </p>
        </div>
      </div>

      {/* Achievements List */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-xl font-semibold text-slate-900">
              Earned Badges &amp; Milestones
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              Demonstrated badges (teal) upgrade to Parent-Verified (amber) when approved in Parent View.
            </p>
          </div>
        </div>

        {loading ? (
          <p className="py-8 text-sm text-slate-500">Loading your milestones...</p>
        ) : achievements.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <Award className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-medium text-slate-700">
              No Study Proof badges yet
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Head to Study Proof Studio, paste your notes or upload a page, and pass the grounded quiz to earn your first Demonstrated badge.
            </p>
          </div>
        ) : (
          <div className="mt-4 divide-y divide-slate-100">
            {achievements.map((ach) => {
              const isParentVerified = ach.verification_level === 'parent';
              return (
                <div
                  key={ach.id}
                  className="py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-4">
                    {ach.proof_artifact_url ? (
                      <img
                        src={ach.proof_artifact_url}
                        alt={`Proof crest for ${ach.title}`}
                        className="w-14 h-14 rounded-xl border border-slate-200 object-cover shrink-0 bg-[#0F172A]"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-xl bg-[#0F172A] border border-slate-700 flex items-center justify-center shrink-0">
                        <Award
                          className={`w-6 h-6 ${
                            isParentVerified ? 'text-amber-400' : 'text-sky-400'
                          }`}
                        />
                      </div>
                    )}

                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-medium text-slate-800">{ach.subject}</span>
                        <span aria-hidden="true">·</span>
                        <span>{ach.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">Score {ach.quiz_score}%</span>
                        {ach.recovery_used && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Completed recovery pass</span>
                          </>
                        )}
                      </div>
                      <h3 className="text-base font-semibold text-slate-900">
                        {ach.title}
                      </h3>
                      <p className="text-xs text-slate-600">
                        Concepts: {ach.concept_tags.join(' · ')}
                      </p>
                      <p className="font-mono text-[10px] text-slate-400">
                        Hash {ach.cryptographic_hash.slice(0, 16)}
                      </p>
                      {ach.parent_note && (
                        <p className="text-xs text-amber-800 pt-1">
                          Parent note: “{ach.parent_note}”
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {isParentVerified ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-lg">
                        <CheckCircle2 className="w-4 h-4 text-amber-600" />
                        <span>Parent-Verified</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0E6B76] bg-teal-50 border border-teal-200 px-3 py-1.5 rounded-lg">
                        <Award className="w-4 h-4 text-[#0E6B76]" />
                        <span>Demonstrated</span>
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Saved Study Reflection Posts */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
        <div className="pb-4 border-b border-slate-100">
          <h2 className="text-xl font-semibold text-slate-900 flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-[#0E6B76]" />
            <span>Saved Study Reflections</span>
          </h2>
          <p className="text-xs text-slate-600 mt-1">
            Private, safety-verified notes from your Study Proof sessions.
          </p>
        </div>

        {posts.length === 0 ? (
          <p className="py-8 text-sm text-slate-500">
            No saved reflections yet. Save a reflection after completing a Study Proof quiz.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-slate-100">
            {posts.map((post) => (
              <article key={post.id} className="py-5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-slate-800">{post.subject}</span>
                    <span aria-hidden="true">·</span>
                    <span>Effort Tier {post.learning_effort_tier}/3</span>
                    <span aria-hidden="true">·</span>
                    <span>{post.concept_tags.join(' · ')}</span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Safety Shield Approved</span>
                  </span>
                </div>
                <h3 className="text-base font-semibold text-slate-900">{post.title}</h3>
                <p className="text-sm text-slate-700 leading-relaxed">{post.reflection_text}</p>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
