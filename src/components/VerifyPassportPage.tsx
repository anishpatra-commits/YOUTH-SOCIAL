import { useEffect, useState } from 'react';
import { ArrowLeft, Award, CheckCircle2, Loader2, ShieldAlert, ShieldCheck } from 'lucide-react';
import { getVerifiedPassportByHash, type VerifiedPassportDoc } from '../lib/sprint3Storage';
import { LiquidGlassSurface } from './LiquidGlassSurface';
import { ProofCrestSvg } from './ProofCrestSvg';

interface VerifyPassportPageProps {
  hash: string;
  onBackHome: () => void;
}

export function VerifyPassportPage({ hash, onBackHome }: VerifyPassportPageProps) {
  const [loading, setLoading] = useState(true);
  const [record, setRecord] = useState<VerifiedPassportDoc | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cleanHash = hash.trim().toLowerCase();
  const isValidFormat = /^[a-f0-9]{64}$/.test(cleanHash);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      if (!isValidFormat) {
        setRecord(null);
        setLoading(false);
        return;
      }
      try {
        const res = await getVerifiedPassportByHash(cleanHash);
        if (active) {
          setRecord(res);
          setLoading(false);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to verify milestone hash.');
          setLoading(false);
        }
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [cleanHash, isValidFormat]);

  return (
    <div className="min-h-screen text-[#0F172A] dark:text-[#F8FAFC] flex flex-col">
      <div className="px-4 sm:px-6 pt-3">
        <header className="max-w-4xl mx-auto liquid-glass-dock liquid-specular-rim rounded-full px-5 h-14 flex items-center justify-between gap-4">
          <span className="font-display text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
            ProofCraft Verify
          </span>
          <LiquidGlassSurface
            as="button"
            variant="secondary"
            onClick={onBackHome}
            className="px-4 py-1.5 text-xs cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to ProofCraft</span>
          </LiquidGlassSurface>
        </header>
      </div>

      <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 py-10 sm:py-12">
        <LiquidGlassSurface variant="card" hoverTiltMax={2.5} className="p-6 sm:p-8" contentClassName="space-y-6">
          <div className="space-y-1 border-b border-slate-200/70 dark:border-white/10 pb-5">
            <p className="text-xs font-semibold text-[#0E6B76] dark:text-sky-400 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4" />
              <span>Public Cryptographic Milestone Check · Zero Personal Data Exposed</span>
            </p>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              Growth Passport Verification
            </h1>
            <p className="font-mono text-xs text-slate-500 dark:text-slate-400 break-all pt-1">
              Hash: {cleanHash || '(none)'}
            </p>
          </div>

          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-500 dark:text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin text-[#0E6B76] dark:text-sky-400" />
              <span>Checking SHA-256 proof registry...</span>
            </div>
          ) : !isValidFormat ? (
            <div className="p-5 rounded-2xl bg-rose-500/12 border border-rose-500/35 flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <div className="text-xs text-rose-900 dark:text-rose-200 space-y-1">
                <p className="font-semibold text-sm">Invalid Verification Hash Format</p>
                <p>
                  ProofCraft verification URLs require an exact 64-character lowercase SHA-256 hexadecimal hash.
                </p>
              </div>
            </div>
          ) : error ? (
            <div className="p-5 rounded-2xl bg-amber-500/15 border border-amber-500/35 text-xs text-amber-900 dark:text-amber-200">
              {error}
            </div>
          ) : !record ? (
            <div className="p-6 rounded-2xl glass-subcard text-center space-y-2">
              <ShieldAlert className="w-8 h-8 text-slate-400 dark:text-slate-500 mx-auto" />
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                No Verified Milestone Found for This Hash
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md mx-auto">
                The hash may belong to an unexported record, or the learner/parent deleted their Growth Passport data under DPDP/COPPA controls.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="p-4 rounded-2xl bg-emerald-500/12 border border-emerald-500/35 flex items-center gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <div className="text-xs text-emerald-950 dark:text-emerald-100">
                  <p className="font-bold text-sm">
                    Authentic ProofCraft Milestone Verified
                  </p>
                  <p>
                    Record matches cryptographic SHA-256 fingerprint without revealing student identity or raw study notes.
                  </p>
                </div>
              </div>

              <div className="p-6 rounded-3xl border border-white/15 bg-[#070C1A] text-white flex flex-col sm:flex-row items-center sm:items-start gap-6 shadow-inner">
                <div className="shimmer-crest-frame shrink-0">
                  <ProofCrestSvg
                    svgMarkup={record.proof_artifact_svg}
                    title={record.title}
                    isParentVerified={record.verification_level === 'parent'}
                    className="w-28 h-28 rounded-[14px] bg-[#070C1A] shrink-0 overflow-hidden"
                    iconClassName="w-10 h-10"
                  />
                </div>

                <div className="space-y-2 text-center sm:text-left">
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-xs">
                    <span
                      className={`px-2.5 py-0.5 rounded-full font-semibold inline-flex items-center gap-1 ${
                        record.verification_level === 'parent'
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                          : 'bg-sky-500/20 text-sky-300 border border-sky-400/40'
                      }`}
                    >
                      <Award className="w-3.5 h-3.5" />
                      <span>
                        {record.verification_level === 'parent'
                          ? 'Parent-Verified Milestone'
                          : 'AI-Demonstrated Milestone'}
                      </span>
                    </span>
                    <span className="text-slate-400">{record.subject}</span>
                  </div>

                  <h2 className="text-xl font-bold text-white">{record.title}</h2>

                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-4 text-xs font-mono text-slate-300 pt-1 tabular-nums">
                    <span>Proof Score: {record.quiz_score}%</span>
                    <span>Issued: {record.issued_date}</span>
                    {record.verified_at_date && (
                      <span>Parent Verified: {record.verified_at_date}</span>
                    )}
                    {record.recovery_used && (
                      <span className="text-emerald-300 font-semibold">
                        Completed via Adaptive Recovery Pass
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </LiquidGlassSurface>
      </main>
    </div>
  );
}
