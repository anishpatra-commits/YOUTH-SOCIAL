import { FormEvent, useEffect, useState } from 'react';
import {
  AlertCircle,
  AtSign,
  Building2,
  CheckCircle2,
  GraduationCap,
  Loader2,
  ShieldCheck,
  Sparkles,
  User,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { normalizeHandleInput, type AccountRole } from '../lib/linkStorage';
import { LiquidGlassSurface } from './LiquidGlassSurface';

export function OnboardingScreen() {
  const { user, completeOnboarding, checkHandleAvailability, signOut } = useAuth();

  const [fullName, setFullName] = useState(() => user?.displayName?.trim() || '');
  const [idName, setIdName] = useState(() => {
    const base = (user?.displayName || user?.email?.split('@')[0] || 'learner')
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 20);
    return base.length >= 3 ? base : '';
  });

  const [role, setRole] = useState<AccountRole>('student');
  const [ageBand, setAgeBand] = useState<'14-15' | '16-17'>('14-15');
  const [institutionName, setInstitutionName] = useState('');
  const [schoolCode, setSchoolCode] = useState('');

  const [handleState, setHandleState] = useState<{
    checking: boolean;
    valid: boolean;
    available: boolean;
    normalized: string;
    reason?: string;
  }>({
    checking: false,
    valid: false,
    available: false,
    normalized: '',
  });

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const clean = normalizeHandleInput(idName);
    if (!clean) {
      setHandleState({
        checking: false,
        valid: false,
        available: false,
        normalized: '',
        reason: 'Choose a unique @id_name handle.',
      });
      return;
    }

    let cancelled = false;
    setHandleState((prev) => ({ ...prev, checking: true, normalized: clean }));

    const timer = window.setTimeout(async () => {
      const res = await checkHandleAvailability(clean);
      if (!cancelled) {
        setHandleState({
          checking: false,
          valid: res.valid,
          available: res.available,
          normalized: res.normalized,
          reason: res.reason,
        });
      }
    }, 260);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [idName, checkHandleAvailability]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await completeOnboarding({
        fullName,
        idName,
        role,
        ageBand,
        institutionName,
        schoolCode,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to finish onboarding.');
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-8rem)] flex items-center justify-center py-6">
      <LiquidGlassSurface variant="card" hoverTiltMax={2} className="w-full max-w-2xl p-6 sm:p-9" contentClassName="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200/70 dark:border-white/10 pb-5">
          <div>
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0E6B76] dark:text-sky-400">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Welcome to ProofCraft Observatory</span>
            </p>
            <h1 className="mt-1 text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
              Complete your verified profile
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
              Signed in as <span className="font-mono font-semibold">{user?.email}</span>. Pick your permanent account role and unique handle.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void signOut()}
            className="text-xs font-semibold text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
          >
            Switch Google account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-[#0E6B76] dark:text-sky-400" />
                <span>Full Name *</span>
              </span>
              <input
                type="text"
                required
                maxLength={80}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Aryan Verma"
                className="w-full px-3.5 py-2.5 rounded-xl glass-input text-sm"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <AtSign className="w-3.5 h-3.5 text-[#0E6B76] dark:text-sky-400" />
                <span>Unique ID Name *</span>
              </span>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-sm text-slate-400">
                  @
                </span>
                <input
                  type="text"
                  required
                  maxLength={24}
                  value={idName}
                  onChange={(e) =>
                    setIdName(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))
                  }
                  placeholder="aryan_builds"
                  className="w-full pl-8 pr-3.5 py-2.5 rounded-xl glass-input font-mono text-sm"
                />
              </div>
              <div className="min-h-[1.25rem] text-[11px] flex items-center gap-1.5">
                {handleState.checking ? (
                  <span className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>Checking handle availability...</span>
                  </span>
                ) : handleState.valid && handleState.available ? (
                  <span className="text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>@{handleState.normalized} is available</span>
                  </span>
                ) : (
                  <span className="text-amber-700 dark:text-amber-300 inline-flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{handleState.reason || 'Lowercase letters, numbers, and underscores only.'}</span>
                  </span>
                )}
              </div>
            </label>
          </div>

          <div className="space-y-2.5">
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Account Role *
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(
                [
                  {
                    id: 'student',
                    title: 'Student',
                    subtitle: 'Ages 14–17 · Quizzes, 90s Oral Defense & Constellation',
                    icon: GraduationCap,
                    accent: 'border-sky-500/50 bg-sky-500/12 text-[#0E6B76] dark:text-sky-300',
                  },
                  {
                    id: 'parent',
                    title: 'Parent / Guardian',
                    subtitle: 'Verify child via OTP · Milestones & Weekly Digest',
                    icon: Users,
                    accent: 'border-amber-500/50 bg-amber-500/12 text-amber-800 dark:text-amber-300',
                  },
                  {
                    id: 'school',
                    title: 'School / Educator',
                    subtitle: 'Invite students via OTP · Verified School Circle roster',
                    icon: Building2,
                    accent: 'border-emerald-500/50 bg-emerald-500/12 text-emerald-800 dark:text-emerald-300',
                  },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const selected = role === item.id;
                return (
                  <LiquidGlassSurface
                    as="button"
                    key={item.id}
                    variant="subcard"
                    hoverTiltMax={5}
                    pressTiltMax={9}
                    onClick={() => setRole(item.id)}
                    className={`p-4 text-left cursor-pointer ${
                      selected
                        ? `${item.accent} !border-cyan-400/60 shadow-[0_12px_30px_-10px_rgba(6,182,212,0.35),inset_0_1.5px_1px_rgba(255,255,255,0.38)]`
                        : ''
                    }`}
                  >
                    <div className="w-full space-y-2 text-left">
                      <div className="flex items-center justify-between w-full">
                        <Icon className="w-5 h-5" />
                        {selected && <CheckCircle2 className="w-4 h-4" />}
                      </div>
                      <p className="text-sm font-bold text-slate-900 dark:text-white">{item.title}</p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed font-normal">
                        {item.subtitle}
                      </p>
                    </div>
                  </LiquidGlassSurface>
                );
              })}
            </div>
          </div>

          {role === 'student' && (
            <div className="glass-subcard rounded-2xl p-4 space-y-2.5">
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Select your age band (keeps Circles age-separated)
              </span>
              <div className="flex flex-wrap gap-2.5">
                {(['14-15', '16-17'] as const).map((band) => (
                  <button
                    key={band}
                    type="button"
                    onClick={() => setAgeBand(band)}
                    className={`px-4 py-2 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                      ageBand === band
                        ? 'glass-pill-primary'
                        : 'glass-subcard text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    Ages {band}
                  </button>
                ))}
              </div>
            </div>
          )}

          {role === 'school' && (
            <div className="glass-subcard rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Institution / School Name *
                </span>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={institutionName}
                  onChange={(e) => setInstitutionName(e.target.value)}
                  placeholder="e.g. Horizon STEM Academy"
                  className="w-full px-3.5 py-2 rounded-xl glass-input text-sm"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  School Code (optional)
                </span>
                <input
                  type="text"
                  maxLength={40}
                  value={schoolCode}
                  onChange={(e) => setSchoolCode(e.target.value)}
                  placeholder="e.g. HSA-2026"
                  className="w-full px-3.5 py-2 rounded-xl glass-input font-mono text-sm"
                />
              </label>
            </div>
          )}

          {error && (
            <p className="p-3.5 rounded-2xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-800 dark:text-rose-200 font-medium">
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-200/70 dark:border-white/10">
            <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Handles are unique · Parent &amp; School access requires 6-digit verification</span>
            </span>

            <LiquidGlassSurface
              as="button"
              variant="primary"
              magnetic
              type="submit"
              disabled={submitting || handleState.checking || !handleState.available}
              className="px-6 py-3 text-sm cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Setting up workspace...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Complete Onboarding</span>
                </>
              )}
            </LiquidGlassSurface>
          </div>
        </form>
      </LiquidGlassSurface>
    </div>
  );
}
