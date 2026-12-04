import { useState } from 'react';
import { Award, BookOpen, CheckCircle2, LogOut, ShieldCheck, UserCheck } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { StudyProofStudio } from './components/StudyProofStudio';
import { TeenAchievementsPanel } from './components/TeenAchievementsPanel';
import { ParentInboxView } from './components/ParentInboxView';
import { DiscoverDeckView } from './components/DiscoverDeckView';
import { ConstellationView } from './components/ConstellationView';

type TeenTab = 'discover' | 'studio' | 'constellation' | 'achievements';

function WorkspaceShell() {
  const { user, profile, loading, authError, signInWithGoogle, signOut, switchDemoRole } =
    useAuth();
  const [teenTab, setTeenTab] = useState<TeenTab>('studio');

  const activeRole = profile?.active_demo_role ?? 'teen';

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col">
      {/* Strict 3-Zone Top Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <span className="font-display text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            ProofCraft
          </span>

          {user ? (
            <>
              {/* Zone 2: Clean single-line navigation links */}
              <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
                {activeRole === 'teen' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setTeenTab('discover')}
                      className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        teenTab === 'discover'
                          ? 'text-[#0E6B76] font-semibold underline underline-offset-8 decoration-2'
                          : 'hover:text-slate-900'
                      }`}
                    >
                      Discover
                    </button>
                    <button
                      type="button"
                      onClick={() => setTeenTab('studio')}
                      className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        teenTab === 'studio'
                          ? 'text-[#0E6B76] font-semibold underline underline-offset-8 decoration-2'
                          : 'hover:text-slate-900'
                      }`}
                    >
                      Study Proof
                    </button>
                    <button
                      type="button"
                      onClick={() => setTeenTab('constellation')}
                      className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        teenTab === 'constellation'
                          ? 'text-[#0E6B76] font-semibold underline underline-offset-8 decoration-2'
                          : 'hover:text-slate-900'
                      }`}
                    >
                      My Constellation
                    </button>
                    <button
                      type="button"
                      onClick={() => setTeenTab('achievements')}
                      className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        teenTab === 'achievements'
                          ? 'text-[#0E6B76] font-semibold underline underline-offset-8 decoration-2'
                          : 'hover:text-slate-900'
                      }`}
                    >
                      Achievements
                    </button>
                  </>
                ) : (
                  <span className="text-amber-700 font-semibold whitespace-nowrap shrink-0">
                    Parent Verification Inbox
                  </span>
                )}
              </nav>

              {/* Zone 3: Teen / Parent Role Switcher + Sign Out */}
              <div className="flex items-center gap-3 shrink-0">
                <div
                  role="group"
                  aria-label="Teen or Parent View Switcher"
                  className="flex items-center p-1 bg-slate-100 rounded-xl border border-slate-200"
                >
                  <button
                    type="button"
                    onClick={() => switchDemoRole('teen')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      activeRole === 'teen'
                        ? 'bg-white text-[#0E6B76] shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Teen View
                  </button>
                  <button
                    type="button"
                    onClick={() => switchDemoRole('parent')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      activeRole === 'parent'
                        ? 'bg-white text-amber-700 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Parent View
                  </button>
                </div>

                <button
                  type="button"
                  onClick={signOut}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Sign Out</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
                <span className="whitespace-nowrap shrink-0">Study Proof</span>
                <span className="whitespace-nowrap shrink-0">Safety Shield</span>
                <span className="whitespace-nowrap shrink-0">Parent Trust</span>
              </nav>
              <button
                type="button"
                onClick={signInWithGoogle}
                className="px-4 py-2 rounded-xl bg-[#0E6B76] hover:bg-[#0B5660] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sign in with Google
              </button>
            </>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-8 sm:py-10">
        {loading ? (
          <div className="py-24 text-center text-sm text-slate-500">
            Loading your workspace...
          </div>
        ) : !user ? (
          /* Signed-Out Welcome Split Layout */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch py-6">
            <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
              <div className="space-y-4">
                <p className="text-xs font-semibold text-[#0E6B76]">
                  Privacy-first social learning · Ages 14–17
                </p>
                <h1 className="text-4xl sm:text-5xl font-bold text-slate-900 leading-[1.15]">
                  Prove what you understand, not hours on a screen.
                </h1>
                <p className="text-base text-slate-600 leading-relaxed max-w-xl">
                  Turn study notes, textbook photos, or PDFs into grounded quizzes with gentle recovery passes, automatic minor-safety checks, and 1-click parent milestone verification.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={signInWithGoogle}
                  className="px-6 py-3.5 rounded-xl bg-[#0E6B76] hover:bg-[#0B5660] text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  Continue with Google to Enter ProofCraft
                </button>
              </div>

              {authError && (
                <p className="text-sm text-rose-700 font-medium">{authError}</p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-200">
                <div>
                  <p className="text-sm font-semibold text-slate-900">No open chat</p>
                  <p className="text-xs text-slate-600 mt-1">
                    Zero public leaderboards or random DMs.
                  </p>
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-900">Minor privacy on</p>
                  <p className="text-xs text-slate-600 mt-1">
                    AI quiz calls run with zero server storage.
                  </p>
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-900">1-Click Parent Trust</p>
                  <p className="text-xs text-slate-600 mt-1">
                    Test Teen &amp; Parent views with one switch.
                  </p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-8 flex flex-col justify-between space-y-6">
              <div>
                <p className="text-xs font-medium text-slate-500">
                  Verification Progression
                </p>
                <h2 className="mt-1 text-xl font-semibold text-slate-900">
                  From raw notes to verified milestones
                </h2>
              </div>

              <div className="space-y-4">
                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex items-start gap-3">
                  <BookOpen className="w-5 h-5 text-slate-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-semibold text-slate-900">1. Upload Study Material</p>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Paste notes or upload a photo/PDF with EXIF/GPS metadata stripped.
                    </p>
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-teal-200 bg-teal-50/60 flex items-start gap-3">
                  <Award className="w-5 h-5 text-[#0E6B76] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-semibold text-slate-900">2. Earn Demonstrated Badge</p>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Pass a grounded quiz or complete a “Needs one more pass” recovery quiz.
                    </p>
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/60 flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-semibold text-slate-900">3. Parent-Verified in 1 Click</p>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Toggle Parent View at the top to approve the milestone calmly.
                    </p>
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 flex items-center gap-2 text-xs text-slate-500">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>Protected by sub-second Safety Shield before saving posts</span>
              </div>
            </div>
          </div>
        ) : (
          /* Signed-In Sprint 1 Workspace */
          <div className="space-y-6">
            {/* Mobile Sub-Navigation when in Teen View */}
            {activeRole === 'teen' && (
              <div className="flex md:hidden flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
                {(
                  [
                    { id: 'discover', label: 'Discover' },
                    { id: 'studio', label: 'Study Proof' },
                    { id: 'constellation', label: 'Constellation' },
                    { id: 'achievements', label: 'Achievements' },
                  ] as Array<{ id: TeenTab; label: string }>
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTeenTab(item.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer ${
                      teenTab === item.id
                        ? 'bg-[#0E6B76] text-white'
                        : 'bg-white border border-slate-200 text-slate-700'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}

            {/* Active Role Context Line */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <div className="flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-slate-500" />
                <span>
                  Signed in as <strong className="text-slate-800">{profile?.display_handle || 'Learner'}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Active mode:{' '}
                  <strong className={activeRole === 'parent' ? 'text-amber-700' : 'text-[#0E6B76]'}>
                    {activeRole === 'parent' ? 'Parent / Guardian' : 'Teen Learner'}
                  </strong>
                </span>
              </div>
            </div>

            {activeRole === 'teen' ? (
              teenTab === 'discover' ? (
                <DiscoverDeckView />
              ) : teenTab === 'studio' ? (
                <StudyProofStudio
                  onOpenConstellation={() => setTeenTab('constellation')}
                />
              ) : teenTab === 'constellation' ? (
                <ConstellationView
                  onGoToStudyProof={() => setTeenTab('studio')}
                />
              ) : (
                <TeenAchievementsPanel />
              )
            ) : (
              <ParentInboxView />
            )}
          </div>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white py-4">
        <div className="max-w-6xl mx-auto px-6 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>ProofCraft · Privacy-First Study Proof &amp; Parent Trust</span>
          <span>No open chat · No public leaderboards · Minor privacy enforced</span>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <WorkspaceShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
