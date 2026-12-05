import { useEffect, useState } from 'react';
import { Award, BookOpen, CheckCircle2, ShieldCheck } from 'lucide-react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { AchievementRecord, StudyPostRecord } from '../lib/studyStorage';
import { ProofCrestSvg } from './ProofCrestSvg';
import { LiquidGlassSurface } from './LiquidGlassSurface';
import { ScrollProgressBar, ScrollReveal } from './ScrollReveal';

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
      <ScrollProgressBar />
      {/* Compact Verification Ladder Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <ScrollReveal delay={0}>
        <LiquidGlassSurface variant="card" pressable hoverTiltMax={5} pressTiltMax={9} className="p-5 h-full">
          <p className="text-xs text-slate-500 dark:text-slate-400">AI-Demonstrated Badges</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-[#0E6B76] dark:text-cyan-300 tabular-nums">
            {demonstratedCount}
          </p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
            Awaiting 1-click parent verification
          </p>
        </LiquidGlassSurface>
        </ScrollReveal>

        <ScrollReveal delay={0.06}>
        <LiquidGlassSurface variant="card" pressable hoverTiltMax={5} pressTiltMax={9} className="p-5 h-full">
          <p className="text-xs text-slate-500 dark:text-slate-400">Parent-Verified Milestones</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-amber-600 dark:text-amber-400 tabular-nums">
            {parentVerifiedCount}
          </p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
            Confirmed by your linked parent
          </p>
        </LiquidGlassSurface>
        </ScrollReveal>

        <ScrollReveal delay={0.12}>
        <LiquidGlassSurface variant="card" pressable hoverTiltMax={5} pressTiltMax={9} className="p-5 h-full">
          <p className="text-xs text-slate-500 dark:text-slate-400">Safe Study Reflections</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
            {posts.length}
          </p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
            Cleared by Decisions API Safety Shield
          </p>
        </LiquidGlassSurface>
        </ScrollReveal>
      </div>

      {/* Achievements List */}
      <ScrollReveal>
      <LiquidGlassSurface as="section" variant="card" hoverTiltMax={2} className="p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200/70 dark:border-white/10">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              Earned Badges &amp; Milestones
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
              Demonstrated badges (cyan) upgrade to Parent-Verified (amber) when approved in Parent View.
            </p>
          </div>
        </div>

        {loading ? (
          <p className="py-8 text-sm text-slate-500 dark:text-slate-400">Loading your milestones...</p>
        ) : achievements.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <Award className="w-8 h-8 text-slate-400 dark:text-slate-500 mx-auto" />
            <p className="text-sm font-semibold text-slate-800 dark:text-white">
              No Study Proof badges yet
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Head to Study Proof Studio, paste your notes or upload a page, and pass the grounded quiz to earn your first Demonstrated badge.
            </p>
          </div>
        ) : (
          <div className="mt-4 divide-y divide-slate-200/70 dark:divide-white/10">
            {achievements.map((ach) => {
              const isParentVerified = ach.verification_level === 'parent';
              return (
                <div
                  key={ach.id}
                  className="py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-4">
                    <div className="shimmer-crest-frame shrink-0">
                      <ProofCrestSvg
                        svgMarkup={ach.proof_artifact_svg}
                        title={ach.title}
                        isParentVerified={isParentVerified}
                        className="w-16 h-16 rounded-[14px] bg-[#070C1A] shrink-0 overflow-hidden"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">{ach.subject}</span>
                        <span aria-hidden="true">·</span>
                        <span>{ach.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">Score {ach.quiz_score}%</span>
                        {ach.recovery_used && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-emerald-700 dark:text-emerald-300">Completed recovery pass</span>
                          </>
                        )}
                      </div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        {ach.title}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        Concepts: {ach.concept_tags.join(' · ')}
                      </p>
                      <p className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                        Hash {ach.cryptographic_hash.slice(0, 16)}
                      </p>
                      {ach.parent_note && (
                        <p className="text-xs text-amber-700 dark:text-amber-300 pt-1">
                          Parent note: “{ach.parent_note}”
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {isParentVerified ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300 bg-amber-500/15 border border-amber-500/35 px-3.5 py-1.5 rounded-full">
                        <CheckCircle2 className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                        <span>Parent-Verified</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0E6B76] dark:text-sky-300 bg-sky-500/15 border border-sky-500/35 px-3.5 py-1.5 rounded-full">
                        <Award className="w-4 h-4 text-[#0E6B76] dark:text-sky-400" />
                        <span>Demonstrated</span>
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </LiquidGlassSurface>
      </ScrollReveal>

      {/* Saved Study Reflection Posts */}
      <ScrollReveal>
      <LiquidGlassSurface as="section" variant="card" hoverTiltMax={2} className="p-6 sm:p-8">
        <div className="pb-4 border-b border-slate-200/70 dark:border-white/10">
          <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-[#0E6B76] dark:text-sky-400" />
            <span>Saved Study Reflections</span>
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
            Private, safety-verified notes from your Study Proof sessions.
          </p>
        </div>

        {posts.length === 0 ? (
          <p className="py-8 text-sm text-slate-500 dark:text-slate-400">
            No saved reflections yet. Save a reflection after completing a Study Proof quiz.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-slate-200/70 dark:divide-white/10">
            {posts.map((post) => (
              <article key={post.id} className="py-5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">{post.subject}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">Effort Tier {post.learning_effort_tier}/3</span>
                    <span aria-hidden="true">·</span>
                    <span>{post.concept_tags.join(' · ')}</span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300 font-semibold">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Safety Shield Approved</span>
                  </span>
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">{post.title}</h3>
                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">{post.reflection_text}</p>
              </article>
            ))}
          </div>
        )}
      </LiquidGlassSurface>
      </ScrollReveal>
    </div>
  );
}
