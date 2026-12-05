import React, { useState } from 'react';
import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  FileText,
  HelpCircle,
  Image as ImageIcon,
  Loader2,
  Mic,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { processStudyUpload, type ProcessedStudyFile } from '../lib/exifStrip';
import {
  createStudySessionDoc,
  issueDemonstratedAchievement,
  logSafetyCase,
  saveApprovedStudyPost,
  updateStudySessionResult,
  type DifficultyTier,
} from '../lib/studyStorage';
import { syncMasteredKnowledgeNodes } from '../lib/sprint2Storage';
import { syncPortfolioStats } from '../lib/statsStorage';
import { LiveOralDefenseModal, type OralDefenseCompletion } from './LiveOralDefenseModal';
import { ProofCrestSvg } from './ProofCrestSvg';
import { LiquidGlassSurface } from './LiquidGlassSurface';

interface QuizQuestion {
  id: string;
  type: 'mcq' | 'short_answer' | 'application' | 'misconception_check' | 'explain_own_words';
  concept_tag: string;
  prompt: string;
  options: string[];
  rubric_criteria: string[];
  expected_key_points: string[];
  hint: string;
  explanation: string;
}

interface GeneratedAssessment {
  assessment_id: string;
  source_material_hash: string;
  subject: string;
  difficulty: DifficultyTier;
  curriculum_topic: string;
  concept_tags: string[];
  questions: QuizQuestion[];
  grounding_confidence: number;
}

interface GradedQuestionResult {
  id: string;
  concept_tag: string;
  is_correct: boolean;
  score_tier: number;
  feedback: string;
  expected_summary: string;
}

interface GradeResult {
  score: number;
  mastery_state: 'needs_recovery' | 'demonstrated';
  missed_tags: string[];
  question_results: GradedQuestionResult[];
  recovery_questions: QuizQuestion[];
  cryptographic_hash: string | null;
}

interface SafetyResponse {
  approved: boolean;
  action_taken: 'approved' | 'blocked_pii' | 'held_bullying' | 'held_safety' | 'crisis_escalation';
  flagged_reasons: string[];
  user_guidance: string;
  max_risk_score: number;
  confidence: number;
  learning_effort_tier: number;
}

const SAMPLE_PRESETS = [
  {
    label: 'Biology · Photosynthesis',
    subject: 'Biology',
    notes:
      'Photosynthesis happens inside chloroplasts in plant cells. In the light-dependent reactions along the thylakoid membrane, chlorophyll absorbs light energy to split water (H2O), releasing oxygen gas (O2) and producing ATP and NADPH. Next, in the Calvin Cycle inside the stroma, ATP and NADPH power the fixation of carbon dioxide (CO2) via the enzyme RuBisCO to build G3P sugars like glucose. Factors like light intensity, CO2 concentration, and temperature limit the rate of photosynthesis.',
  },
  {
    label: 'Physics · Newton’s Laws',
    subject: 'Physics',
    notes:
      'Newton’s First Law (Inertia) states an object stays at rest or constant velocity unless acted upon by a net external force. Newton’s Second Law links net force, mass, and acceleration as F_net = m * a, meaning doubling net force doubles acceleration while doubling mass halves acceleration. Newton’s Third Law states forces come in equal and opposite action-reaction pairs acting on two different objects—for example, a rocket pushes exhaust gas downward and the gas pushes the rocket upward.',
  },
];

export function StudyProofStudio({
  onOpenConstellation,
}: {
  onOpenConstellation?: () => void;
}) {
  const { user, profile, getIdToken } = useAuth();

  const [subject, setSubject] = useState('');
  const [difficulty, setDifficulty] = useState<DifficultyTier>('intermediate');
  const [notesText, setNotesText] = useState('');
  const [uploadedFile, setUploadedFile] = useState<ProcessedStudyFile | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [assessment, setAssessment] = useState<GeneratedAssessment | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [openHints, setOpenHints] = useState<Record<string, boolean>>({});

  const [grading, setGrading] = useState(false);
  const [gradeError, setGradeError] = useState<string | null>(null);
  const [gradeResult, setGradeResult] = useState<GradeResult | null>(null);

  const [inRecoveryMode, setInRecoveryMode] = useState(false);
  const [recoveryAnswers, setRecoveryAnswers] = useState<Record<string, string>>({});
  const [recoveryUsed, setRecoveryUsed] = useState(false);
  const [achievementMinted, setAchievementMinted] = useState(false);
  const [constellationStatus, setConstellationStatus] = useState<string | null>(null);
  const [quizBadgeSvg, setQuizBadgeSvg] = useState<string>('');
  const [quizBadgeHash, setQuizBadgeHash] = useState<string | null>(null);
  const [quizBadgeNotice, setQuizBadgeNotice] = useState<string | null>(null);

  // Live Oral Defense state
  const [startingOral, setStartingOral] = useState(false);
  const [oralSessionConfig, setOralSessionConfig] = useState<{
    sessionId: string;
    subject: string;
    curriculumTopic: string;
    difficulty: DifficultyTier;
    materialHash: string;
    inputType: 'notes' | 'image' | 'pdf';
    conceptTags: string[];
  } | null>(null);
  const [oralResult, setOralResult] = useState<OralDefenseCompletion | null>(null);

  // Safe Study Post reflection form
  const [postTitle, setPostTitle] = useState('');
  const [postReflection, setPostReflection] = useState('');
  const [checkingSafety, setCheckingSafety] = useState(false);
  const [safetyFeedback, setSafetyFeedback] = useState<SafetyResponse | null>(null);
  const [postSaved, setPostSaved] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    try {
      const processed = await processStudyUpload(file);
      setUploadedFile(processed);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Unable to process file.');
      setUploadedFile(null);
    }
  };

  const handleGenerateQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setGenerateError(null);
    setGradeError(null);
    setGradeResult(null);
    setInRecoveryMode(false);
    setRecoveryUsed(false);
    setAchievementMinted(false);
    setConstellationStatus(null);
    setQuizBadgeSvg('');
    setQuizBadgeHash(null);
    setQuizBadgeNotice(null);
    setOralResult(null);
    setSafetyFeedback(null);
    setPostSaved(false);

    setGenerating(true);
    try {
      const token = await getIdToken();
      const resp = await fetch('/api/study-proof/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          subject: subject.trim(),
          difficulty,
          notesText: notesText.trim(),
          fileBase64: uploadedFile?.base64,
          fileMimeType: uploadedFile?.mimeType,
        }),
      });

      const data = await resp.json();
      if (!resp.ok) {
        if (resp.status === 422 && data.safety) {
          const s = data.safety as SafetyResponse;
          if (s.action_taken !== 'approved') {
            await logSafetyCase({
              caseId: `case_${Date.now()}`,
              uid: user.uid,
              target_type: 'study_material',
              action_taken: s.action_taken,
              flagged_reasons: s.flagged_reasons,
              max_risk_score: s.max_risk_score,
              confidence: s.confidence,
            });
          }
        }
        throw new Error(data.error || 'Could not generate quiz.');
      }

      const generated = data as GeneratedAssessment;
      const inputType: 'notes' | 'image' | 'pdf' = uploadedFile
        ? uploadedFile.mimeType === 'application/pdf'
          ? 'pdf'
          : 'image'
        : 'notes';

      await createStudySessionDoc({
        sessionId: generated.assessment_id,
        uid: user.uid,
        subject: generated.subject,
        curriculum_topic: generated.curriculum_topic,
        difficulty: generated.difficulty,
        material_hash: generated.source_material_hash,
        input_type: inputType,
        concept_tags: generated.concept_tags,
      });

      setAssessment(generated);
      setAnswers({});
      setOpenHints({});
      setPostTitle(`${generated.subject}: ${generated.curriculum_topic}`);
    } catch (err) {
      setGenerateError(err instanceof Error ? err.message : 'Unable to generate quiz.');
    } finally {
      setGenerating(false);
    }
  };

  const handleGradeQuiz = async (isRecoverySubmit: boolean) => {
    if (!user || !assessment) return;
    setGradeError(null);
    setGrading(true);

    try {
      const token = await getIdToken();
      const activeQuestions = isRecoverySubmit
        ? gradeResult?.recovery_questions ?? []
        : assessment.questions;
      const activeAnswers = isRecoverySubmit ? recoveryAnswers : answers;

      const resp = await fetch('/api/study-proof/grade', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          assessment_id: assessment.assessment_id,
          subject: assessment.subject,
          curriculum_topic: assessment.curriculum_topic,
          questions: activeQuestions,
          answers: activeAnswers,
          is_recovery: isRecoverySubmit,
        }),
      });

      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to grade quiz.');
      }

      const result = data as GradeResult;

      await updateStudySessionResult({
        sessionId: assessment.assessment_id,
        missed_tags: result.missed_tags,
        score: result.score,
        mastery_state: result.mastery_state,
        recovery_completed: isRecoverySubmit && result.mastery_state === 'demonstrated',
      });

      if (result.mastery_state === 'demonstrated' && result.cryptographic_hash) {
        const achievementId = `ach_${assessment.assessment_id}`;
        const achievementTitle = `Mastered ${assessment.curriculum_topic}`;
        let mintedBadgeSvg = '';
        let finalHash = result.cryptographic_hash;

        try {
          const badgeResp = await fetch('/api/achievements/mint-badge', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              achievement_id: achievementId,
              title: achievementTitle,
              subject: assessment.subject,
              concept_tags: assessment.concept_tags,
              verification_level: 'demonstrated',
              quiz_score: result.score,
              recovery_used: isRecoverySubmit || recoveryUsed,
            }),
          });
          const badgeData = (await badgeResp.json()) as {
            proof_artifact_svg?: string;
            cryptographic_hash?: string;
            badge_error?: string;
          };
          if (badgeData.cryptographic_hash) {
            finalHash = badgeData.cryptographic_hash;
          }
          setQuizBadgeHash(finalHash);
          if (badgeData.proof_artifact_svg) {
            mintedBadgeSvg = badgeData.proof_artifact_svg;
            setQuizBadgeSvg(mintedBadgeSvg);
          } else if (badgeData.badge_error) {
            setQuizBadgeNotice(badgeData.badge_error);
          }
        } catch {
          setQuizBadgeNotice('Milestone verified; custom crest artwork was skipped.');
        }

        await issueDemonstratedAchievement({
          achievementId,
          uid: user.uid,
          sessionId: assessment.assessment_id,
          title: achievementTitle,
          subject: assessment.subject,
          concept_tags: assessment.concept_tags,
          quiz_score: result.score,
          recovery_used: isRecoverySubmit || recoveryUsed,
          cryptographic_hash: finalHash,
          proof_artifact_svg: mintedBadgeSvg,
        });
        setAchievementMinted(true);
        setInRecoveryMode(false);

        const conceptInputs = assessment.concept_tags.map((tag) => {
          const matchedRes = result.question_results.find(
            (r) => r.concept_tag.toLowerCase() === tag.toLowerCase()
          );
          return {
            label: tag,
            summary:
              matchedRes?.expected_summary ||
              `Demonstrated mastery of ${tag} in ${assessment.curriculum_topic}.`,
          };
        });

        try {
          const embedResp = await fetch('/api/constellation/embed', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              subject: assessment.subject,
              curriculum_topic: assessment.curriculum_topic,
              concepts: conceptInputs,
            }),
          });
          if (embedResp.ok) {
            const embedData = (await embedResp.json()) as {
              embeddings: Array<{ label: string; summary: string; values: number[] }>;
            };
            const syncRes = await syncMasteredKnowledgeNodes({
              uid: user.uid,
              subject: assessment.subject,
              masteryScore: Math.max(0.75, result.score / 100),
              embeddedConcepts: embedData.embeddings,
            });
            void syncPortfolioStats(getIdToken);
            setConstellationStatus(
              `Added ${syncRes.createdOrUpdated} star${syncRes.createdOrUpdated === 1 ? '' : 's'} to My Constellation${
                syncRes.linksCreated > 0
                  ? ` (${syncRes.linksCreated} semantic link${syncRes.linksCreated === 1 ? '' : 's'} formed)`
                  : ''
              }.`
            );
          }
        } catch {
          // Non-blocking if constellation sync encounters a transient error
        }
      } else if (result.mastery_state === 'needs_recovery') {
        setInRecoveryMode(true);
        setRecoveryUsed(true);
        setRecoveryAnswers({});
      }

      setGradeResult(result);
    } catch (err) {
      setGradeError(err instanceof Error ? err.message : 'Error grading answers.');
    } finally {
      setGrading(false);
    }
  };

  const handleSaveStudyPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !assessment) return;
    setPostError(null);
    setSafetyFeedback(null);
    setPostSaved(false);
    setCheckingSafety(true);

    try {
      const token = await getIdToken();
      const resp = await fetch('/api/safety/check', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: postTitle.trim(),
          text: postReflection.trim(),
        }),
      });

      const safety = (await resp.json()) as SafetyResponse & { error?: string };
      if (!resp.ok) {
        throw new Error(safety.error || 'Safety check could not be completed.');
      }

      setSafetyFeedback(safety);

      if (!safety.approved && safety.action_taken !== 'approved') {
        await logSafetyCase({
          caseId: `case_${Date.now()}`,
          uid: user.uid,
          target_type: 'study_post',
          action_taken: safety.action_taken,
          flagged_reasons: safety.flagged_reasons,
          max_risk_score: safety.max_risk_score,
          confidence: safety.confidence,
        });
        return;
      }

      await saveApprovedStudyPost({
        postId: `post_${assessment.assessment_id}_${Date.now()}`,
        uid: user.uid,
        sessionId: assessment.assessment_id,
        author_handle: profile?.display_handle || 'Learner',
        subject: assessment.subject,
        title: postTitle.trim() || assessment.curriculum_topic,
        reflection_text: postReflection.trim(),
        concept_tags: assessment.concept_tags,
        learning_effort_tier: safety.learning_effort_tier,
      });

      setPostSaved(true);
    } catch (err) {
      setPostError(err instanceof Error ? err.message : 'Unable to check and save post.');
    } finally {
      setCheckingSafety(false);
    }
  };

  const handleStartOralFromInput = async () => {
    if (!user) return;
    if (!subject.trim()) {
      setGenerateError('Please enter a Subject before starting Live Oral Defense.');
      return;
    }
    if (!notesText.trim() && !uploadedFile) {
      setGenerateError('Paste study notes or attach a photo/PDF to seed your Live Oral Defense.');
      return;
    }

    setGenerateError(null);
    setOralResult(null);
    setStartingOral(true);

    try {
      const token = await getIdToken();
      const resp = await fetch('/api/study-proof/extract-concepts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          subject: subject.trim(),
          difficulty,
          notesText: notesText.trim(),
          fileBase64: uploadedFile?.base64,
          fileMimeType: uploadedFile?.mimeType,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        if (resp.status === 422 && data.safety) {
          const s = data.safety as SafetyResponse;
          if (s.action_taken !== 'approved') {
            await logSafetyCase({
              caseId: `case_${Date.now()}`,
              uid: user.uid,
              target_type: 'study_material',
              action_taken: s.action_taken,
              flagged_reasons: s.flagged_reasons,
              max_risk_score: s.max_risk_score,
              confidence: s.confidence,
            });
          }
        }
        throw new Error(data.error || 'Could not extract concepts for Oral Defense.');
      }

      const inputType: 'notes' | 'image' | 'pdf' = uploadedFile
        ? uploadedFile.mimeType === 'application/pdf'
          ? 'pdf'
          : 'image'
        : 'notes';

      setOralSessionConfig({
        sessionId: data.assessment_id,
        subject: data.subject,
        curriculumTopic: data.curriculum_topic,
        difficulty: data.difficulty,
        materialHash: data.source_material_hash,
        inputType,
        conceptTags: data.concept_tags,
      });
    } catch (err) {
      setGenerateError(err instanceof Error ? err.message : 'Unable to start Oral Defense.');
    } finally {
      setStartingOral(false);
    }
  };

  const handleStartOralFromAssessment = () => {
    if (!assessment) return;
    setOralResult(null);
    setOralSessionConfig({
      sessionId: `oral_${Date.now()}`,
      subject: assessment.subject,
      curriculumTopic: assessment.curriculum_topic,
      difficulty: assessment.difficulty,
      materialHash: assessment.source_material_hash,
      inputType: uploadedFile
        ? uploadedFile.mimeType === 'application/pdf'
          ? 'pdf'
          : 'image'
        : 'notes',
      conceptTags: assessment.concept_tags,
    });
  };

  const handleReset = () => {
    setAssessment(null);
    setGradeResult(null);
    setAnswers({});
    setRecoveryAnswers({});
    setInRecoveryMode(false);
    setRecoveryUsed(false);
    setAchievementMinted(false);
    setConstellationStatus(null);
    setQuizBadgeSvg('');
    setQuizBadgeHash(null);
    setQuizBadgeNotice(null);
    setOralResult(null);
    setSafetyFeedback(null);
    setUploadedFile(null);
    setUploadError(null);
    setPostSaved(false);
    setPostReflection('');
  };

  return (
    <div className="space-y-8">
      {/* Studio Intro & Input Section */}
      {!assessment ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <LiquidGlassSurface
            variant="card"
            hoverTiltMax={1.5}
            className="lg:col-span-7 p-6 sm:p-8"
          >
            <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-slate-200/70 dark:border-white/10">
              <div>
                <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                  Study Proof Studio
                </h1>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                  Upload notes, textbook photos, or a PDF to prove understanding with a grounded quiz.
                </p>
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#0E6B76] dark:text-cyan-400" />
                <span>Minor privacy on (no raw storage)</span>
              </div>
            </div>

            <form onSubmit={handleGenerateQuiz} className="mt-6 space-y-5">
              {/* Quick sample presets */}
              <div>
                <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                  Quick test samples
                </span>
                <div className="flex flex-wrap gap-2">
                  {SAMPLE_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setSubject(preset.subject);
                        setNotesText(preset.notes);
                      }}
                      className="px-3.5 py-1.5 rounded-full glass-subcard hover:bg-white dark:hover:bg-white/[0.1] text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="subject" className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
                    Subject
                  </label>
                  <input
                    id="subject"
                    type="text"
                    required
                    maxLength={80}
                    placeholder="e.g. Biology, Algebra, World History"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl glass-input text-sm"
                  />
                </div>

                <div>
                  <label htmlFor="difficulty" className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
                    Challenge level
                  </label>
                  <select
                    id="difficulty"
                    value={difficulty}
                    onChange={(e) => setDifficulty(e.target.value as DifficultyTier)}
                    className="w-full px-3.5 py-2.5 rounded-xl glass-input text-sm dark:bg-slate-900/90"
                  >
                    <option value="beginner" className="bg-white dark:bg-slate-900">Beginner (Core concepts)</option>
                    <option value="intermediate" className="bg-white dark:bg-slate-900">Intermediate (Standard)</option>
                    <option value="advanced" className="bg-white dark:bg-slate-900">Advanced (Deep application)</option>
                    <option value="exam_prep" className="bg-white dark:bg-slate-900">Exam Prep (Strict check)</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="study-notes" className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
                  Paste study notes
                </label>
                <textarea
                  id="study-notes"
                  rows={6}
                  maxLength={20000}
                  placeholder="Paste your summary, formulas, or reading notes here..."
                  value={notesText}
                  onChange={(e) => setNotesText(e.target.value)}
                  className="w-full px-3.5 py-3 rounded-xl glass-input text-sm leading-relaxed"
                />
              </div>

              {/* Photo / PDF Upload */}
              <div>
                <span className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
                  Or attach a study photo / PDF
                </span>
                {!uploadedFile ? (
                  <label className="flex flex-col items-center justify-center px-6 py-6 border border-dashed border-slate-300 dark:border-white/20 rounded-2xl glass-subcard hover:border-sky-500/50 transition-colors cursor-pointer">
                    <Upload className="w-5 h-5 text-slate-500 dark:text-sky-400 mb-2" />
                    <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
                      Choose JPG, PNG, WebP photo or PDF
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      GPS and EXIF metadata are stripped automatically in your browser
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      onChange={handleFileChange}
                      className="sr-only"
                    />
                  </label>
                ) : (
                  <div className="flex items-center justify-between gap-4 p-3.5 rounded-2xl glass-subcard">
                    <div className="flex items-center gap-3 min-w-0">
                      {uploadedFile.mimeType === 'application/pdf' ? (
                        <FileText className="w-5 h-5 text-[#0E6B76] dark:text-sky-400 shrink-0" />
                      ) : (
                        <ImageIcon className="w-5 h-5 text-[#0E6B76] dark:text-sky-400 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                          {uploadedFile.fileName}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {uploadedFile.exifStripped
                            ? 'EXIF & GPS metadata stripped'
                            : 'PDF ready for grounded check'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setUploadedFile(null)}
                      aria-label="Remove file"
                      className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-white/10 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}
                {uploadError && (
                  <p className="mt-2 text-xs text-rose-600 dark:text-rose-400 font-medium">{uploadError}</p>
                )}
              </div>

              {generateError && (
                <div className="p-4 rounded-2xl border border-rose-300/70 dark:border-rose-500/35 bg-rose-500/10 text-sm text-rose-900 dark:text-rose-200 flex items-start gap-3">
                  <ShieldAlert className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                  <span>{generateError}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <LiquidGlassSurface
                  as="button"
                  type="submit"
                  variant="primary"
                  magnetic
                  disabled={generating || startingOral}
                  className="w-full sm:w-auto px-6 py-3 text-sm cursor-pointer"
                >
                  {generating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Building grounded quiz...</span>
                    </>
                  ) : (
                    <>
                      <span>Generate Study Proof Quiz</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </LiquidGlassSurface>

                <LiquidGlassSurface
                  as="button"
                  variant="secondary"
                  magnetic
                  disabled={generating || startingOral}
                  onClick={() => void handleStartOralFromInput()}
                  className="w-full sm:w-auto px-5 py-3 text-sm cursor-pointer"
                >
                  {startingOral ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
                      <span>Preparing 90s Defense...</span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-4 h-4 text-[#0E6B76] dark:text-cyan-400" />
                      <span>Defend It (90s Voice)</span>
                    </>
                  )}
                </LiquidGlassSurface>
              </div>
            </form>
          </LiquidGlassSurface>

          {/* Calm Right Column: How Verification Works */}
          <LiquidGlassSurface
            as="article"
            variant="card"
            hoverTiltMax={2.5}
            className="lg:col-span-5 p-6 sm:p-8"
          >
            <div className="space-y-6">
              <div>
                <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                  How Study Proof works
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Progress is earned through demonstrated comprehension, never screen time or popularity.
                </p>
              </div>

            <ol className="space-y-4 border-t border-slate-200/70 dark:border-white/10 pt-5">
              <li className="flex items-start gap-3">
                <span className="font-mono text-xs font-semibold text-[#0E6B76] dark:text-sky-400 pt-0.5 tabular-nums">01</span>
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">Grounded strictly in your notes</p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                    Questions are created directly from your notes, photo, or PDF with zero retention on AI servers.
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400 pt-0.5 tabular-nums">02</span>
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">Needs one more pass recovery</p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                    Missed concepts never show failure scores — they open a calm targeted mini-quiz to lock it in.
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <span className="font-mono text-xs font-semibold text-amber-700 dark:text-amber-400 pt-0.5 tabular-nums">03</span>
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">Demonstrated to Parent-Verified</p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                    Passing mints a Demonstrated badge that appears in the Parent Inbox for 1-click approval.
                  </p>
                </div>
              </li>
            </ol>
            </div>
          </LiquidGlassSurface>
        </div>
      ) : (
        /* Active Quiz / Recovery / Safe Reflection Stage */
        <div className="space-y-6">
          <LiquidGlassSurface variant="card" hoverTiltMax={1.5} className="p-6 sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-6 border-b border-slate-200/70 dark:border-white/10">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                  <span className="font-semibold text-[#0E6B76] dark:text-cyan-400">{assessment.subject}</span>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize">{assessment.difficulty.replace('_', ' ')}</span>
                  <span aria-hidden="true">·</span>
                  <span>{assessment.concept_tags.join(' · ')}</span>
                </div>
                <h2 className="mt-1.5 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                  {assessment.curriculum_topic}
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <LiquidGlassSurface
                  as="button"
                  variant="primary"
                  magnetic
                  onClick={handleStartOralFromAssessment}
                  className="px-4 py-2 text-xs cursor-pointer whitespace-nowrap"
                >
                  <Mic className="w-3.5 h-3.5" />
                  <span>Defend It (90s Voice)</span>
                </LiquidGlassSurface>
                <LiquidGlassSurface
                  as="button"
                  variant="secondary"
                  onClick={handleReset}
                  className="px-4 py-2 text-xs cursor-pointer whitespace-nowrap"
                >
                  New Study Material
                </LiquidGlassSurface>
              </div>
            </div>

            {/* Banner when demonstrated */}
            {achievementMinted && gradeResult?.mastery_state === 'demonstrated' && (
              <div className="mt-6 p-5 rounded-2xl bg-sky-500/12 border border-sky-500/30 backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  {quizBadgeSvg ? (
                    <div className="shimmer-crest-frame shrink-0">
                      <ProofCrestSvg
                        svgMarkup={quizBadgeSvg}
                        title={assessment.curriculum_topic}
                        className="w-14 h-14 rounded-[14px] bg-[#070C1A] shrink-0 overflow-hidden"
                      />
                    </div>
                  ) : (
                    <Award className="w-6 h-6 text-[#0E6B76] dark:text-sky-400 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <p className="text-sm font-bold text-slate-900 dark:text-white">
                      Demonstrated Badge Earned · Score{' '}
                      <span className="font-mono tabular-nums">{gradeResult.score}%</span>
                    </p>
                    <p className="text-xs text-slate-700 dark:text-slate-300 mt-0.5">
                      {recoveryUsed
                        ? 'Completed after a recovery pass! Switch to Parent View above to verify this milestone in 1 click.'
                        : 'Passed on the first pass! Switch to Parent View above to verify this milestone in 1 click.'}
                    </p>
                    {constellationStatus && (
                      <p className="text-xs font-semibold text-[#0E6B76] dark:text-sky-300 mt-1">
                        {constellationStatus}
                      </p>
                    )}
                    {quizBadgeNotice && (
                      <p className="text-xs text-amber-700 dark:text-amber-300 mt-1">
                        {quizBadgeNotice}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  {onOpenConstellation && (
                    <button
                      type="button"
                      onClick={onOpenConstellation}
                      className="px-4 py-2 glass-pill-primary text-xs cursor-pointer whitespace-nowrap"
                    >
                      Open My Constellation
                    </button>
                  )}
                  <span className="font-mono text-xs text-[#0E6B76] dark:text-sky-300 shrink-0">
                    Hash {(quizBadgeHash || gradeResult.cryptographic_hash)?.slice(0, 10)}
                  </span>
                </div>
              </div>
            )}

            {/* Calm Emerald / Sage Frosted Glass Banner when Needs One More Pass */}
            {inRecoveryMode && gradeResult?.mastery_state === 'needs_recovery' && (
              <div className="mt-6 p-5 rounded-2xl bg-emerald-500/12 border border-emerald-500/35 backdrop-blur-xl shadow-[inset_0_1px_0_rgba(16,185,129,0.28)] space-y-3">
                <div className="flex items-start gap-3">
                  <RefreshCw className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-bold text-slate-900 dark:text-white">
                      {gradeResult.missed_tags.length}{' '}
                      {gradeResult.missed_tags.length === 1 ? 'concept needs' : 'concepts need'} one more pass
                    </p>
                    <p className="text-xs text-slate-700 dark:text-emerald-100/90 mt-0.5">
                      Focus areas: {gradeResult.missed_tags.join(' · ')}. Review the feedback below and complete this quick recovery check to earn your Demonstrated badge.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-2 pt-2.5 border-t border-emerald-500/25">
                  {gradeResult.question_results
                    .filter((r) => !r.is_correct)
                    .map((r) => (
                      <p key={r.id} className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                        <span className="font-semibold text-emerald-800 dark:text-emerald-300">{r.concept_tag}:</span> {r.feedback}
                      </p>
                    ))}
                </div>
              </div>
            )}

            {/* Active Questions List */}
            {!achievementMinted && (
              <div className="mt-6 space-y-5">
                {(inRecoveryMode
                  ? gradeResult?.recovery_questions ?? []
                  : assessment.questions
                ).map((q, index) => {
                  const currentMap = inRecoveryMode ? recoveryAnswers : answers;
                  const setMap = inRecoveryMode ? setRecoveryAnswers : setAnswers;

                  return (
                    <div
                      key={q.id}
                      className="p-5 rounded-2xl glass-subcard space-y-3"
                    >
                      <div className="flex items-center justify-between gap-4">
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-mono font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                            Question {index + 1}
                          </span>
                          <span aria-hidden="true"> · </span>
                          <span>{q.concept_tag}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setOpenHints((prev) => ({ ...prev, [q.id]: !prev[q.id] }))
                          }
                          className="text-xs font-semibold text-[#0E6B76] dark:text-sky-400 hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <HelpCircle className="w-3.5 h-3.5" />
                          <span>{openHints[q.id] ? 'Hide hint' : 'Hint'}</span>
                        </button>
                      </div>

                      <p className="text-sm font-medium text-slate-900 dark:text-white leading-relaxed">
                        {q.prompt}
                      </p>

                      {openHints[q.id] && (
                        <p className="text-xs text-slate-700 dark:text-sky-100 bg-sky-500/10 border border-sky-500/25 rounded-xl px-3.5 py-2.5">
                          Hint: {q.hint}
                        </p>
                      )}

                      {q.type === 'mcq' && q.options.length > 0 ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                          {q.options.map((opt) => {
                            const selected = currentMap[q.id] === opt;
                            return (
                              <button
                                key={opt}
                                type="button"
                                onClick={() =>
                                  setMap((prev) => ({ ...prev, [q.id]: opt }))
                                }
                                className={`text-left px-4 py-3 rounded-xl border text-sm transition-all cursor-pointer ${
                                  selected
                                    ? 'border-[#0EA5E9] bg-sky-500/15 text-slate-900 dark:text-white font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.25)]'
                                    : 'border-slate-200/80 dark:border-white/12 bg-white/75 dark:bg-white/[0.04] text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/[0.09]'
                                }`}
                              >
                                {opt}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <textarea
                          rows={3}
                          placeholder="Explain in your own words..."
                          value={currentMap[q.id] ?? ''}
                          onChange={(e) =>
                            setMap((prev) => ({ ...prev, [q.id]: e.target.value }))
                          }
                          className="w-full px-3.5 py-2.5 rounded-xl glass-input text-sm"
                        />
                      )}
                    </div>
                  );
                })}

                {gradeError && (
                  <p className="text-sm text-rose-600 dark:text-rose-400 font-medium">{gradeError}</p>
                )}

                <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
                  <LiquidGlassSurface
                    as="button"
                    variant="secondary"
                    magnetic
                    disabled={grading}
                    onClick={handleStartOralFromAssessment}
                    className="px-4 py-2.5 text-xs cursor-pointer"
                  >
                    <Mic className="w-3.5 h-3.5 text-[#0E6B76] dark:text-cyan-400" />
                    <span>Defend It (90s Voice)</span>
                  </LiquidGlassSurface>
                  <LiquidGlassSurface
                    as="button"
                    variant="primary"
                    magnetic
                    disabled={grading}
                    onClick={() => handleGradeQuiz(inRecoveryMode)}
                    className="px-6 py-2.5 text-sm cursor-pointer"
                  >
                    {grading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Checking understanding...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4" />
                        <span>
                          {inRecoveryMode
                            ? 'Complete Recovery Pass'
                            : 'Submit Answers'}
                        </span>
                      </>
                    )}
                  </LiquidGlassSurface>
                </div>
              </div>
            )}

            {/* Question breakdown after demonstrated */}
            {achievementMinted && gradeResult && (
              <div className="mt-6 space-y-3">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Verified Concept Breakdown
                </h3>
                <div className="divide-y divide-slate-200/70 dark:divide-white/10 rounded-[20px] liquid-glass-sub overflow-hidden">
                  {gradeResult.question_results.map((r) => (
                    <div key={r.id} className="p-4 flex items-start gap-3">
                      <CheckCircle2 className="w-4 h-4 text-[#0E6B76] dark:text-cyan-400 shrink-0 mt-0.5" />
                      <div>
                        <p className="text-xs font-semibold text-slate-900 dark:text-white">
                          {r.concept_tag}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                          {r.feedback}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </LiquidGlassSurface>

          {/* Safe Study Reflection Post (Safety Shield Demo) */}
          <LiquidGlassSurface variant="card" hoverTiltMax={1.5} className="p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200/70 dark:border-white/10">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <BookOpen className="w-5 h-5 text-[#0E6B76] dark:text-sky-400" />
                  <span>Save a Study Reflection Post</span>
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                  Every post passes the Safety Shield before saving — phone numbers, addresses, school names, and bullying are automatically blocked.
                </p>
              </div>
              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                Safety Shield Active
              </span>
            </div>

            <form onSubmit={handleSaveStudyPost} className="mt-5 space-y-4">
              <div>
                <label htmlFor="post-title" className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
                  Reflection headline
                </label>
                <input
                  id="post-title"
                  type="text"
                  required
                  maxLength={140}
                  value={postTitle}
                  onChange={(e) => setPostTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl glass-input text-sm"
                />
              </div>

              <div>
                <label htmlFor="post-reflection" className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
                  What clicked for you?
                </label>
                <textarea
                  id="post-reflection"
                  rows={3}
                  required
                  maxLength={1500}
                  placeholder="Share a key takeaway (avoid personal phone numbers, home addresses, school names, or unkind comments)..."
                  value={postReflection}
                  onChange={(e) => setPostReflection(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl glass-input text-sm"
                />
              </div>

              {safetyFeedback && !safetyFeedback.approved && (
                <div className="p-4 rounded-2xl border border-rose-400/35 bg-rose-500/12 space-y-1.5">
                  <div className="flex items-center gap-2 text-sm font-semibold text-rose-900 dark:text-rose-200">
                    <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                    <span>
                      Blocked by Safety Shield · {safetyFeedback.flagged_reasons.join(' · ')}
                    </span>
                  </div>
                  <p className="text-xs text-rose-800 dark:text-rose-200/90 leading-relaxed">
                    {safetyFeedback.user_guidance}
                  </p>
                </div>
              )}

              {postSaved && (
                <div className="p-4 rounded-2xl border border-emerald-500/35 bg-emerald-500/12 flex items-center gap-2.5 text-sm text-emerald-900 dark:text-emerald-200">
                  <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>
                    Safety Shield cleared (Effort Tier {safetyFeedback?.learning_effort_tier ?? 2}/3) and saved to your Study Log.
                  </span>
                </div>
              )}

              {postError && (
                <p className="text-sm text-rose-600 dark:text-rose-400 font-medium">{postError}</p>
              )}

              <LiquidGlassSurface
                as="button"
                type="submit"
                variant="primary"
                magnetic
                disabled={checkingSafety}
                className="px-5 py-2.5 text-sm cursor-pointer"
              >
                {checkingSafety ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Running Safety Shield...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>Check Safety &amp; Save Post</span>
                  </>
                )}
              </LiquidGlassSurface>
            </form>
          </LiquidGlassSurface>
        </div>
      )}

      {/* Oral Defense Outcome Card */}
      {oralResult && (
        <div
          className={`p-5 rounded-3xl border backdrop-blur-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
            oralResult.mastery_state === 'demonstrated'
              ? 'bg-sky-500/12 border-sky-500/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
              : 'bg-emerald-500/12 border-emerald-500/35 shadow-[inset_0_1px_0_rgba(16,185,129,0.25)]'
          }`}
        >
          <div className="flex items-start gap-3.5">
            {oralResult.proof_artifact_svg ? (
              <div className="shimmer-crest-frame shrink-0">
                <ProofCrestSvg
                  svgMarkup={oralResult.proof_artifact_svg}
                  title="Oral defense crest"
                  className="w-14 h-14 rounded-[14px] bg-[#070C1A] shrink-0 overflow-hidden"
                />
              </div>
            ) : (
              <Sparkles className="w-6 h-6 text-[#0E6B76] dark:text-sky-400 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1">
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                {oralResult.mastery_state === 'demonstrated'
                  ? `90s Oral Defense Demonstrated · Score ${oralResult.score}%`
                  : `Oral Defense Needs One More Pass · Score ${oralResult.score}%`}
              </p>
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                {oralResult.feedback}
              </p>
              {oralResult.missed_tags.length > 0 && (
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Revisit: {oralResult.missed_tags.join(' · ')}
                </p>
              )}
              {oralResult.constellationMessage && (
                <p className="text-xs font-semibold text-[#0E6B76] dark:text-sky-300">
                  {oralResult.constellationMessage}
                </p>
              )}
              {oralResult.badgeNotice && (
                <p className="text-xs text-amber-700 dark:text-amber-300">{oralResult.badgeNotice}</p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {onOpenConstellation && oralResult.mastery_state === 'demonstrated' && (
              <button
                type="button"
                onClick={onOpenConstellation}
                className="px-4 py-2 glass-pill-primary text-xs cursor-pointer whitespace-nowrap"
              >
                Open My Constellation
              </button>
            )}
            {oralResult.cryptographic_hash && (
              <span className="font-mono text-xs text-[#0E6B76] dark:text-sky-300">
                Hash {oralResult.cryptographic_hash.slice(0, 10)}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Live Oral Defense Modal */}
      {oralSessionConfig && (
        <LiveOralDefenseModal
          sessionId={oralSessionConfig.sessionId}
          subject={oralSessionConfig.subject}
          curriculumTopic={oralSessionConfig.curriculumTopic}
          difficulty={oralSessionConfig.difficulty}
          materialHash={oralSessionConfig.materialHash}
          inputType={oralSessionConfig.inputType}
          conceptTags={oralSessionConfig.conceptTags}
          onClose={() => setOralSessionConfig(null)}
          onDefenseCompleted={(res) => {
            setOralSessionConfig(null);
            setOralResult(res);
          }}
        />
      )}
    </div>
  );
}
