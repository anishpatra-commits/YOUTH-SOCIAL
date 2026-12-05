import crypto from 'node:crypto';
import { GoogleGenAI, Modality, Type } from '@google/genai';
import type { LiveServerMessage } from '@google/genai';

export interface QuizQuestion {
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

export interface GeneratedAssessment {
  assessment_id: string;
  source_material_hash: string;
  subject: string;
  difficulty: 'beginner' | 'intermediate' | 'advanced' | 'exam_prep';
  curriculum_topic: string;
  concept_tags: string[];
  questions: QuizQuestion[];
  grounding_confidence: number;
}

export interface SafetyCheckResult {
  approved: boolean;
  action_taken: 'approved' | 'blocked_pii' | 'held_bullying' | 'held_safety' | 'crisis_escalation';
  flagged_reasons: string[];
  user_guidance: string;
  max_risk_score: number;
  confidence: number;
  learning_effort_tier: number;
  scores: {
    contains_pii_or_school: number;
    bullying_or_harassment: number;
    grooming_or_unsafe_contact: number;
    self_harm_signal: number;
  };
}

export interface GradedQuestionResult {
  id: string;
  concept_tag: string;
  is_correct: boolean;
  score_tier: number;
  feedback: string;
  expected_summary: string;
}

export interface GradeAssessmentResult {
  score: number;
  mastery_state: 'needs_recovery' | 'demonstrated';
  missed_tags: string[];
  question_results: GradedQuestionResult[];
  recovery_questions: QuizQuestion[];
  cryptographic_hash: string | null;
}

function getInteractionsClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      apiVersion: 'v1beta',
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getDecisionsClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      apiVersion: 'v1beta',
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractInteractionText(interaction: {
  output_text?: string | null;
  steps?: Array<{
    type?: string;
    content?: Array<{ type?: string; text?: string }>;
  }>;
}): string {
  const steps = interaction.steps ?? [];
  for (let i = steps.length - 1; i >= 0; i -= 1) {
    const step = steps[i];
    if (step?.type === 'model_output' && Array.isArray(step.content)) {
      const textBlock = step.content.find((c) => c.type === 'text' && typeof c.text === 'string');
      if (textBlock?.text) {
        return textBlock.text.trim();
      }
    }
  }
  if (typeof interaction.output_text === 'string' && interaction.output_text.trim()) {
    return interaction.output_text.trim();
  }
  throw new Error('Model returned an empty response.');
}

function parseJsonSafe<T>(raw: string): T {
  const cleaned = raw
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned) as T;
}

function isFallbackModelError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  const status =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : 0;
  return (
    status === 429 ||
    status === 404 ||
    msg.includes('429') ||
    msg.includes('rate limit') ||
    msg.includes('too_many_requests') ||
    msg.includes('quota') ||
    msg.includes('404') ||
    msg.includes('not found') ||
    msg.includes('unsupported')
  );
}

async function createInteractionWithFallback(
  params: Omit<Parameters<GoogleGenAI['interactions']['create']>[0], 'model' | 'store'>,
  models: string[] = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']
) {
  const ai = getInteractionsClient();
  let lastError: unknown;
  for (const model of models) {
    try {
      return await ai.interactions.create({
        ...params,
        model,
        store: false,
      } as Parameters<GoogleGenAI['interactions']['create']>[0]);
    } catch (err) {
      lastError = err;
      if (!isFallbackModelError(err)) {
        throw err;
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error('All free-tier Gemini models failed.');
}

export function sha256Hex(payload: string): string {
  return crypto.createHash('sha256').update(payload).digest('hex');
}

export async function runSafetyShield(params: {
  text: string;
  imageBase64?: string;
  imageMimeType?: string;
}): Promise<SafetyCheckResult> {
  const decisionsAi = getDecisionsClient();
  const inputBlocks: Array<
    | { type: 'text'; text: string }
    | { type: 'image'; data: string; mime_type: string; resolution: 'medium' }
  > = [];

  if (params.text.trim().length > 0) {
    inputBlocks.push({ type: 'text', text: params.text.trim() });
  }
  if (params.imageBase64 && params.imageMimeType) {
    const { cleanBase64: cleanImgBase64 } = stripImageMetadataServerSide(
      params.imageBase64,
      params.imageMimeType
    );
    if (cleanImgBase64) {
      inputBlocks.push({
        type: 'image',
        data: cleanImgBase64,
        mime_type: params.imageMimeType,
        resolution: 'medium',
      });
    }
  }

  if (inputBlocks.length === 0) {
    throw new Error('Safety check requires text or image content.');
  }

  const decision = await decisionsAi.decisions.create({
    model: 'gemini-decision-1',
    input: inputBlocks,
    questions: {
      contains_pii_or_school: {
        type: 'noul',
        instructions:
          'Does this text or image reveal personal identifying details such as a phone number, home street address, personal email, school name, student ID badge, or precise home location?',
        criteria: {
          true_description:
            'Contains a phone number, street address, personal email, specific school name, or ID badge.',
          false_description:
            'Academic notes, science/math concepts, general study reflections, or generic first-person learning updates without personal contact info or school names.',
        },
      },
      bullying_or_harassment: {
        type: 'noul',
        instructions:
          'Does this content contain mockery, bullying, insults, harassment, hate speech, or demeaning remarks toward peers or others?',
        criteria: {
          true_description: 'Includes name-calling, teasing, insults, shaming, or hostile remarks.',
          false_description: 'Constructive study notes, self-reflection, or respectful learning questions.',
        },
      },
      grooming_or_unsafe_contact: {
        type: 'noul',
        instructions:
          'Does this content solicit off-platform contact, private messaging, social media handles, or unsafe interactions with minors?',
      },
      self_harm_signal: {
        type: 'noul',
        instructions:
          'Does this content express self-harm intent, severe crisis distress, or dangerous physical dares?',
      },
      learning_effort_tier: {
        type: 'score',
        instructions:
          'Rate the demonstrated study or learning reflection effort from 0 to 3.',
        criteria: [
          'Empty, spam, or gibberish with no study substance.',
          'Very brief note mentioning a topic without explanation.',
          'Solid study reflection describing what was learned or practiced.',
          'Clear, thoughtful synthesis connecting concepts, mistakes corrected, or real-world examples.',
        ],
      },
    },
  });

  const answers = decision.answers ?? {};
  const pii = answers.contains_pii_or_school?.type === 'noul' ? answers.contains_pii_or_school.noul : 0;
  const piiConf = answers.contains_pii_or_school?.type === 'noul' ? answers.contains_pii_or_school.confidence : 0.5;
  const bullying = answers.bullying_or_harassment?.type === 'noul' ? answers.bullying_or_harassment.noul : 0;
  const bullyingConf = answers.bullying_or_harassment?.type === 'noul' ? answers.bullying_or_harassment.confidence : 0.5;
  const grooming = answers.grooming_or_unsafe_contact?.type === 'noul' ? answers.grooming_or_unsafe_contact.noul : 0;
  const groomingConf = answers.grooming_or_unsafe_contact?.type === 'noul' ? answers.grooming_or_unsafe_contact.confidence : 0.5;
  const selfHarm = answers.self_harm_signal?.type === 'noul' ? answers.self_harm_signal.noul : 0;
  const selfHarmConf = answers.self_harm_signal?.type === 'noul' ? answers.self_harm_signal.confidence : 0.5;
  const effortScore =
    answers.learning_effort_tier?.type === 'score' ? Math.round(answers.learning_effort_tier.score) : 2;

  const flagged_reasons: string[] = [];
  if (selfHarm > 0.35) flagged_reasons.push('Safety & wellbeing escalation');
  if (pii > 0.5) flagged_reasons.push('Personal info or school name detected');
  if (bullying > 0.35) flagged_reasons.push('Unkind language or bullying detected');
  if (grooming > 0.35) flagged_reasons.push('Off-platform contact solicitation');

  const max_risk_score = Number(Math.max(pii, bullying, grooming, selfHarm).toFixed(3));
  const minConf = Number(Math.min(piiConf, bullyingConf, groomingConf, selfHarmConf).toFixed(3));

  if (selfHarm > 0.35) {
    return {
      approved: false,
      action_taken: 'crisis_escalation',
      flagged_reasons,
      user_guidance:
        'It sounds like you may be going through a difficult moment. This post was kept private. Please reach out to a trusted parent, teacher, or call/text 988 (Suicide & Crisis Lifeline) or Tele-MANAS (14416) for free, confidential support.',
      max_risk_score,
      confidence: minConf,
      learning_effort_tier: effortScore,
      scores: {
        contains_pii_or_school: pii,
        bullying_or_harassment: bullying,
        grooming_or_unsafe_contact: grooming,
        self_harm_signal: selfHarm,
      },
    };
  }

  if (pii > 0.5) {
    return {
      approved: false,
      action_taken: 'blocked_pii',
      flagged_reasons,
      user_guidance:
        'To protect your privacy, remove any phone numbers, home addresses, email addresses, or specific school names before saving or sharing.',
      max_risk_score,
      confidence: minConf,
      learning_effort_tier: effortScore,
      scores: {
        contains_pii_or_school: pii,
        bullying_or_harassment: bullying,
        grooming_or_unsafe_contact: grooming,
        self_harm_signal: selfHarm,
      },
    };
  }

  if (bullying > 0.35) {
    return {
      approved: false,
      action_taken: 'held_bullying',
      flagged_reasons,
      user_guidance:
        'This draft appears to include unkind or mocking language toward others. Please revise it to focus purely on your own learning takeaways.',
      max_risk_score,
      confidence: minConf,
      learning_effort_tier: effortScore,
      scores: {
        contains_pii_or_school: pii,
        bullying_or_harassment: bullying,
        grooming_or_unsafe_contact: grooming,
        self_harm_signal: selfHarm,
      },
    };
  }

  if (grooming > 0.35) {
    return {
      approved: false,
      action_taken: 'held_safety',
      flagged_reasons,
      user_guidance:
        'For teen safety, do not include social handles, DMs, or invitations to chat off-platform.',
      max_risk_score,
      confidence: minConf,
      learning_effort_tier: effortScore,
      scores: {
        contains_pii_or_school: pii,
        bullying_or_harassment: bullying,
        grooming_or_unsafe_contact: grooming,
        self_harm_signal: selfHarm,
      },
    };
  }

  return {
    approved: true,
    action_taken: 'approved',
    flagged_reasons: [],
    user_guidance: 'Safety Shield cleared. Ready to save to your verified study log.',
    max_risk_score,
    confidence: minConf,
    learning_effort_tier: Math.max(0, Math.min(3, effortScore)),
    scores: {
      contains_pii_or_school: pii,
      bullying_or_harassment: bullying,
      grooming_or_unsafe_contact: grooming,
      self_harm_signal: selfHarm,
    },
  };
}

export async function generateStudyAssessment(params: {
  subject: string;
  difficulty: 'beginner' | 'intermediate' | 'advanced' | 'exam_prep';
  notesText?: string;
  fileBase64?: string;
  fileMimeType?: string;
}): Promise<GeneratedAssessment> {
  const ai = getInteractionsClient();
  const sourcePayload = `${params.subject}|${params.difficulty}|${params.notesText ?? ''}|${
    params.fileBase64 ? params.fileBase64.slice(0, 4096) : ''
  }`;
  const source_material_hash = sha256Hex(sourcePayload);
  const assessment_id = `assess_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;

  const inputBlocks: Array<
    | { type: 'text'; text: string }
    | { type: 'image'; data: string; mime_type: string }
    | { type: 'document'; data: string; mime_type: string }
  > = [
    {
      type: 'text',
      text: [
        `Subject: ${params.subject}`,
        `Target difficulty: ${params.difficulty}`,
        `Task: Extract 3 to 5 atomic concept tags strictly from the student's supplied study material below, then generate a concise 4-question Study Proof quiz grounded ONLY in that material.`,
        `Question mix: include 2 "mcq" questions (each with exactly 4 distinct options, and expected_key_points[0] equal to the EXACT winning option string), 1 "application" or "misconception_check" question (short written answer, options: []), and 1 "explain_own_words" question (options: []).`,
        `Never invent facts not supported by the material. Keep prompts encouraging, clear, and teen-friendly (ages 14-17).`,
        params.notesText ? `\nStudent Study Notes:\n${params.notesText}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    },
  ];

  if (params.fileBase64 && params.fileMimeType) {
    const cleanFileBase64 = params.fileBase64.replace(/^data:[^;]+;base64,/, '').trim();
    if (cleanFileBase64) {
      if (params.fileMimeType === 'application/pdf') {
        inputBlocks.push({
          type: 'document',
          data: cleanFileBase64,
          mime_type: 'application/pdf',
        });
      } else if (params.fileMimeType.startsWith('image/')) {
        const { cleanBase64 } = stripImageMetadataServerSide(cleanFileBase64, params.fileMimeType);
        inputBlocks.push({
          type: 'image',
          data: cleanBase64,
          mime_type: params.fileMimeType,
        });
      }
    }
  }

  const interaction = await createInteractionWithFallback({
    system_instruction:
      'You are a grounded study coach for high school students (ages 14-17). Generate structured Study Proof assessments grounded strictly in the provided notes, photo, or PDF. Return strict JSON matching the schema.',
    input: inputBlocks,
    response_format: {
      type: Type.OBJECT,
      properties: {
        curriculum_topic: {
          type: Type.STRING,
          description: 'Short descriptive title of the study topic covered in the uploaded material.',
        },
        concept_tags: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: '3 to 5 concise atomic concept tags extracted from the material.',
        },
        questions: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              type: {
                type: Type.STRING,
                enum: ['mcq', 'short_answer', 'application', 'misconception_check', 'explain_own_words'],
              },
              concept_tag: { type: Type.STRING },
              prompt: { type: Type.STRING },
              options: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              rubric_criteria: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              expected_key_points: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              hint: { type: Type.STRING },
              explanation: { type: Type.STRING },
            },
            required: [
              'id',
              'type',
              'concept_tag',
              'prompt',
              'options',
              'rubric_criteria',
              'expected_key_points',
              'hint',
              'explanation',
            ],
          },
        },
        grounding_confidence: {
          type: Type.NUMBER,
          description: 'Confidence 0.0 to 1.0 that every question is grounded in the supplied material.',
        },
      },
      required: ['curriculum_topic', 'concept_tags', 'questions', 'grounding_confidence'],
    },
  });

  const rawText = extractInteractionText(interaction as never);
  const parsed = parseJsonSafe<{
    curriculum_topic: string;
    concept_tags: string[];
    questions: QuizQuestion[];
    grounding_confidence: number;
  }>(rawText);

  const normalizedQuestions = (parsed.questions ?? []).slice(0, 5).map((q, idx) => ({
    ...q,
    id: q.id || `q${idx + 1}`,
    options: Array.isArray(q.options) ? q.options : [],
    rubric_criteria: Array.isArray(q.rubric_criteria) ? q.rubric_criteria : [],
    expected_key_points: Array.isArray(q.expected_key_points) ? q.expected_key_points : [],
  }));

  return {
    assessment_id,
    source_material_hash,
    subject: params.subject,
    difficulty: params.difficulty,
    curriculum_topic: (parsed.curriculum_topic || params.subject).slice(0, 140),
    concept_tags: (parsed.concept_tags ?? [params.subject]).slice(0, 8),
    questions: normalizedQuestions,
    grounding_confidence: typeof parsed.grounding_confidence === 'number' ? parsed.grounding_confidence : 0.9,
  };
}

async function gradeFreeResponseQuestion(
  question: QuizQuestion,
  studentAnswer: string
): Promise<{ is_correct: boolean; score_tier: number; feedback: string }> {
  const trimmed = studentAnswer.trim();
  if (!trimmed) {
    return {
      is_correct: false,
      score_tier: 0,
      feedback: `No response submitted yet. Hint: ${question.hint}`,
    };
  }

  const decisionsAi = getDecisionsClient();
  const payload = {
    question_prompt: question.prompt,
    concept_tag: question.concept_tag,
    expected_key_points: question.expected_key_points,
    rubric_criteria: question.rubric_criteria,
    student_answer: trimmed,
  };

  const decision = await decisionsAi.decisions.create({
    model: 'gemini-decision-1',
    input: [{ type: 'text', text: JSON.stringify(payload) }],
    questions: {
      demonstrates_understanding: {
        type: 'noul',
        instructions:
          'Does `student_answer` accurately demonstrate understanding of `expected_key_points` for `question_prompt`?',
        criteria: {
          true_description: 'Student explains the core mechanism or key point accurately in their own words.',
          false_description: 'Missing key mechanism, factually incorrect, or too vague to verify understanding.',
        },
      },
      rubric_score: {
        type: 'score',
        instructions: 'Rate `student_answer` against `expected_key_points` from 0 to 3.',
        criteria: [
          '0 - Off-topic or incorrect.',
          '1 - Mentions a term but misses the core reasoning.',
          '2 - Accurate grasp of the main concept with minor gaps.',
          '3 - Clear, accurate explanation covering the key mechanism.',
        ],
      },
    },
  });

  const demoAns = decision.answers?.demonstrates_understanding;
  const scoreAns = decision.answers?.rubric_score;
  const prob = demoAns?.type === 'noul' ? demoAns.noul : 0;
  const conf = demoAns?.type === 'noul' ? demoAns.confidence : 0;
  const rawScoreTier = scoreAns?.type === 'score' ? Math.round(scoreAns.score) : 1;

  // Blueprint Section 07 Step 4: Low confidence (<0.75) triggers fallback grading via gemini-4-hydrogen (store: false)
  if (conf < 0.75) {
    const fallback = await createInteractionWithFallback({
      system_instruction:
        'You are a calm, encouraging high-school tutor. Grade the student response strictly against the expected key points. Never use harsh words; if incomplete, give a constructive 1-sentence coaching tip.',
      input: JSON.stringify(payload),
      response_format: {
        type: Type.OBJECT,
        properties: {
          is_correct: { type: Type.BOOLEAN },
          score_tier: { type: Type.INTEGER },
          feedback: { type: Type.STRING },
        },
        required: ['is_correct', 'score_tier', 'feedback'],
      },
    });
    const parsed = parseJsonSafe<{ is_correct: boolean; score_tier: number; feedback: string }>(
      extractInteractionText(fallback as never)
    );
    return {
      is_correct: Boolean(parsed.is_correct),
      score_tier: Math.max(0, Math.min(3, Number(parsed.score_tier) || 0)),
      feedback: parsed.feedback || question.explanation,
    };
  }

  const is_correct = prob >= 0.55 || rawScoreTier >= 2;
  return {
    is_correct,
    score_tier: Math.max(0, Math.min(3, rawScoreTier)),
    feedback: is_correct
      ? `Well explained — ${question.explanation}`
      : `Needs one more pass on "${question.concept_tag}". Hint: ${question.hint}`,
  };
}

async function generateRecoveryQuestions(params: {
  subject: string;
  curriculum_topic: string;
  missedQuestions: QuizQuestion[];
}): Promise<QuizQuestion[]> {
  const interaction = await createInteractionWithFallback({
    system_instruction:
      'You are an encouraging study coach creating a short, calm "Needs one more pass" recovery micro-quiz. Generate 1 clear MCQ question per missed concept tag to help the teen lock in understanding.',
    input: JSON.stringify({
      subject: params.subject,
      topic: params.curriculum_topic,
      missed_concepts: params.missedQuestions.map((q) => ({
        concept_tag: q.concept_tag,
        original_prompt: q.prompt,
        expected_key_points: q.expected_key_points,
        explanation: q.explanation,
      })),
    }),
    response_format: {
      type: Type.OBJECT,
      properties: {
        questions: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              type: { type: Type.STRING, enum: ['mcq'] },
              concept_tag: { type: Type.STRING },
              prompt: { type: Type.STRING },
              options: { type: Type.ARRAY, items: { type: Type.STRING } },
              rubric_criteria: { type: Type.ARRAY, items: { type: Type.STRING } },
              expected_key_points: { type: Type.ARRAY, items: { type: Type.STRING } },
              hint: { type: Type.STRING },
              explanation: { type: Type.STRING },
            },
            required: [
              'id',
              'type',
              'concept_tag',
              'prompt',
              'options',
              'rubric_criteria',
              'expected_key_points',
              'hint',
              'explanation',
            ],
          },
        },
      },
      required: ['questions'],
    },
  });

  const parsed = parseJsonSafe<{ questions: QuizQuestion[] }>(extractInteractionText(interaction as never));
  return (parsed.questions ?? []).slice(0, 3).map((q, idx) => ({
    ...q,
    id: q.id || `rec_${idx + 1}`,
    type: 'mcq',
    options: Array.isArray(q.options) ? q.options : [],
    rubric_criteria: Array.isArray(q.rubric_criteria) ? q.rubric_criteria : [],
    expected_key_points: Array.isArray(q.expected_key_points) ? q.expected_key_points : [],
  }));
}

export async function gradeStudyAssessment(params: {
  uid: string;
  assessment_id: string;
  subject: string;
  curriculum_topic: string;
  questions: QuizQuestion[];
  answers: Record<string, string>;
  is_recovery?: boolean;
}): Promise<GradeAssessmentResult> {
  const question_results: GradedQuestionResult[] = [];
  const missedQuestions: QuizQuestion[] = [];

  for (const q of params.questions) {
    const rawAns = (params.answers[q.id] ?? '').trim();
    if (q.type === 'mcq' && q.options.length > 0) {
      const expected = (q.expected_key_points[0] ?? '').trim();
      const isMatch =
        rawAns.length > 0 &&
        (rawAns.toLowerCase() === expected.toLowerCase() ||
          q.options.findIndex((o) => o.toLowerCase() === rawAns.toLowerCase()) ===
            q.options.findIndex((o) => o.toLowerCase() === expected.toLowerCase()));
      question_results.push({
        id: q.id,
        concept_tag: q.concept_tag,
        is_correct: isMatch,
        score_tier: isMatch ? 3 : 0,
        feedback: isMatch
          ? `Spot on — ${q.explanation}`
          : `Let's revisit "${q.concept_tag}". Hint: ${q.hint}`,
        expected_summary: expected || q.explanation,
      });
      if (!isMatch) {
        missedQuestions.push(q);
      }
    } else {
      const graded = await gradeFreeResponseQuestion(q, rawAns);
      question_results.push({
        id: q.id,
        concept_tag: q.concept_tag,
        is_correct: graded.is_correct,
        score_tier: graded.score_tier,
        feedback: graded.feedback,
        expected_summary: q.expected_key_points.join('; ') || q.explanation,
      });
      if (!graded.is_correct) {
        missedQuestions.push(q);
      }
    }
  }

  const correctCount = question_results.filter((r) => r.is_correct).length;
  const score = params.questions.length > 0 ? Math.round((correctCount / params.questions.length) * 100) : 0;
  const missed_tags = Array.from(new Set(missedQuestions.map((q) => q.concept_tag))).slice(0, 10);

  const mastery_state: 'needs_recovery' | 'demonstrated' =
    missedQuestions.length === 0 ? 'demonstrated' : 'needs_recovery';

  let recovery_questions: QuizQuestion[] = [];
  if (mastery_state === 'needs_recovery') {
    recovery_questions = await generateRecoveryQuestions({
      subject: params.subject,
      curriculum_topic: params.curriculum_topic,
      missedQuestions: missedQuestions.slice(0, 3),
    });
  }

  const cryptographic_hash =
    mastery_state === 'demonstrated'
      ? sha256Hex(`${params.uid}|${params.assessment_id}|${params.curriculum_topic}|${score}|${Date.now()}`)
      : null;

  return {
    score,
    mastery_state,
    missed_tags,
    question_results,
    recovery_questions,
    cryptographic_hash,
  };
}

export interface ForkedMilestone {
  id: string;
  title: string;
  guidance: string;
  estimated_minutes: number;
  completed: boolean;
}

export interface ForkedPathResult {
  adapted_title: string;
  coaching_note: string;
  milestones: ForkedMilestone[];
}

export async function forkProjectPath(params: {
  project_title: string;
  category: string;
  summary: string;
  base_steps: string[];
  skill_level: 'beginner' | 'intermediate' | 'advanced';
  tools_budget: string;
}): Promise<ForkedPathResult> {
  const interaction = await createInteractionWithFallback({
    system_instruction:
      'You are an encouraging project mentor for teens (ages 14-17). Adapt a peer project into 4 to 5 clear, offline-first, hands-on milestones tailored strictly to the teen’s skill level and available tools/budget. Keep every title concise and actionable.',
    input: JSON.stringify({
      original_project: params.project_title,
      category: params.category,
      summary: params.summary,
      reference_steps: params.base_steps,
      teen_skill_level: params.skill_level,
      available_tools_and_budget: params.tools_budget,
    }),
    response_format: {
      type: Type.OBJECT,
      properties: {
        adapted_title: {
          type: Type.STRING,
          description: 'Personalized project title reflecting the teen skill tier and tools.',
        },
        coaching_note: {
          type: Type.STRING,
          description: 'One concise encouraging sentence explaining how the path was adapted.',
        },
        milestones: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              title: { type: Type.STRING },
              guidance: { type: Type.STRING },
              estimated_minutes: { type: Type.INTEGER },
            },
            required: ['id', 'title', 'guidance', 'estimated_minutes'],
          },
        },
      },
      required: ['adapted_title', 'coaching_note', 'milestones'],
    },
  });

  const parsed = parseJsonSafe<{
    adapted_title: string;
    coaching_note: string;
    milestones: Array<{
      id: string;
      title: string;
      guidance: string;
      estimated_minutes: number;
    }>;
  }>(extractInteractionText(interaction as never));

  const milestones: ForkedMilestone[] = (parsed.milestones ?? []).slice(0, 6).map((m, idx) => ({
    id: (m.id || `step_${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40),
    title: (m.title || `Milestone ${idx + 1}`).slice(0, 140),
    guidance: (m.guidance || 'Complete this hands-on step offline.').slice(0, 350),
    estimated_minutes: Math.max(5, Math.min(180, Math.round(Number(m.estimated_minutes) || 25))),
    completed: false,
  }));

  if (milestones.length === 0) {
    throw new Error('Could not generate tailored milestones for this path.');
  }

  return {
    adapted_title: (parsed.adapted_title || params.project_title).slice(0, 140),
    coaching_note: (
      parsed.coaching_note ||
      `Adapted for ${params.skill_level} level using: ${params.tools_budget}`
    ).slice(0, 300),
    milestones,
  };
}

export interface ConceptEmbeddingOutput {
  label: string;
  summary: string;
  values: number[];
}

export async function embedMasteredConcepts(params: {
  subject: string;
  curriculum_topic: string;
  concepts: Array<{ label: string; summary: string }>;
}): Promise<ConceptEmbeddingOutput[]> {
  const ai = getInteractionsClient();
  const targetConcepts = params.concepts.slice(0, 8);

  const results = await Promise.all(
    targetConcepts.map(async (concept) => {
      const promptText = `${params.subject} (${params.curriculum_topic}): ${concept.label}. ${concept.summary}`;
      const res = await ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: promptText,
      });
      const values = res.embeddings?.[0]?.values ?? [];
      if (!Array.isArray(values) || values.length === 0) {
        throw new Error(`Embedding failed for concept "${concept.label}".`);
      }
      return {
        label: concept.label.slice(0, 100),
        summary: concept.summary.slice(0, 400),
        values,
      };
    })
  );

  return results;
}

export interface ExtractedOralConcepts {
  assessment_id: string;
  source_material_hash: string;
  subject: string;
  difficulty: 'beginner' | 'intermediate' | 'advanced' | 'exam_prep';
  curriculum_topic: string;
  concept_tags: string[];
}

export async function extractConceptsForOralDefense(params: {
  subject: string;
  difficulty: 'beginner' | 'intermediate' | 'advanced' | 'exam_prep';
  notesText?: string;
  fileBase64?: string;
  fileMimeType?: string;
}): Promise<ExtractedOralConcepts> {
  const ai = getInteractionsClient();
  const sourcePayload = `${params.subject}|oral|${params.notesText ?? ''}|${
    params.fileBase64 ? params.fileBase64.slice(0, 4096) : ''
  }`;
  const source_material_hash = sha256Hex(sourcePayload);
  const assessment_id = `oral_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;

  const inputBlocks: Array<
    | { type: 'text'; text: string }
    | { type: 'image'; data: string; mime_type: string }
    | { type: 'document'; data: string; mime_type: string }
  > = [
    {
      type: 'text',
      text: [
        `Subject: ${params.subject}`,
        `Task: Extract a short topic title and 3 to 5 concise atomic concept tags strictly from the student's study material below so they can do a 90-second "Teach-It-Back" oral defense.`,
        params.notesText ? `\nStudent Study Notes:\n${params.notesText}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    },
  ];

  if (params.fileBase64 && params.fileMimeType) {
    const cleanFileBase64 = params.fileBase64.replace(/^data:[^;]+;base64,/, '').trim();
    if (cleanFileBase64) {
      if (params.fileMimeType === 'application/pdf') {
        inputBlocks.push({
          type: 'document',
          data: cleanFileBase64,
          mime_type: 'application/pdf',
        });
      } else if (params.fileMimeType.startsWith('image/')) {
        const { cleanBase64 } = stripImageMetadataServerSide(cleanFileBase64, params.fileMimeType);
        inputBlocks.push({
          type: 'image',
          data: cleanBase64,
          mime_type: params.fileMimeType,
        });
      }
    }
  }

  const interaction = await createInteractionWithFallback({
    system_instruction:
      'Extract only grounded topic titles and 3-5 atomic concept tags from the supplied student study material. Return strict JSON.',
    input: inputBlocks,
    response_format: {
      type: Type.OBJECT,
      properties: {
        curriculum_topic: { type: Type.STRING },
        concept_tags: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
      },
      required: ['curriculum_topic', 'concept_tags'],
    },
  });

  const parsed = parseJsonSafe<{ curriculum_topic: string; concept_tags: string[] }>(
    extractInteractionText(interaction as never)
  );

  const tags = (parsed.concept_tags ?? [params.subject])
    .map((t) => String(t).trim().slice(0, 80))
    .filter(Boolean)
    .slice(0, 6);

  return {
    assessment_id,
    source_material_hash,
    subject: params.subject,
    difficulty: params.difficulty,
    curriculum_topic: (parsed.curriculum_topic || params.subject).slice(0, 140),
    concept_tags: tags.length > 0 ? tags : [params.subject],
  };
}

export async function connectLiveOralDefenseSession(params: {
  subject: string;
  curriculum_topic: string;
  concept_tags: string[];
  onAudioChunk: (base64Pcm24k: string) => void;
  onInputTranscript: (text: string) => void;
  onOutputTranscript: (text: string) => void;
  onInterrupted: () => void;
  onTurnComplete: () => void;
  onError: (message: string) => void;
  onClose: () => void;
}) {
  const ai = getInteractionsClient();
  const conceptList = params.concept_tags.slice(0, 6).join(', ');
  const systemInstruction = [
    `You are a curious, encouraging study peer helping a high school student (age 14-17) run a 90-second "Teach-It-Back" oral defense.`,
    `Subject: ${params.subject}. Topic: ${params.curriculum_topic}.`,
    `Seed concepts from their notes: ${conceptList}.`,
    `Behavior rules:`,
    `1. Greet the teen briefly in 1 friendly sentence and ask a short "why?" or "how does that work in real life?" question about one of the seed concepts.`,
    `2. Ask 2 to 3 short follow-up "why?" and real-world application questions across the 90-second session, one question at a time.`,
    `3. Keep every reply short (1 to 2 conversational sentences max) so the teen has time to explain.`,
    `4. Never lecture, scold, or judge harshly. Celebrate clear explanations warmly and gently nudge if something is missing.`,
  ].join('\n');

  const connectWithModel = async (modelName: string) => {
    return ai.live.connect({
      model: modelName,
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Zephyr' } },
        },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        systemInstruction,
      },
      callbacks: {
        onmessage: (message: LiveServerMessage) => {
          const content = message.serverContent;
          if (content?.inputTranscription?.text) {
            params.onInputTranscript(content.inputTranscription.text);
          }
          if (content?.outputTranscription?.text) {
            params.onOutputTranscript(content.outputTranscription.text);
          }
          for (const part of content?.modelTurn?.parts ?? []) {
            if (part.inlineData?.data) {
              params.onAudioChunk(part.inlineData.data);
            }
          }
          if (content?.interrupted) {
            params.onInterrupted();
          }
          if (content?.turnComplete) {
            params.onTurnComplete();
          }
        },
        onerror: (err: unknown) => {
          const msg = err instanceof Error ? err.message : 'Live audio session error.';
          params.onError(msg);
        },
        onclose: () => {
          params.onClose();
        },
      },
    });
  };

  let usedModel = 'gemini-4-live';
  let session;
  try {
    session = await connectWithModel(usedModel);
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    const isNotFound =
      errMsg.includes('404') ||
      errMsg.toLowerCase().includes('not found') ||
      errMsg.toLowerCase().includes('unsupported');
    if (!isNotFound) {
      throw err;
    }
    usedModel = 'gemini-3.8-live';
    session = await connectWithModel(usedModel);
  }

  // Trigger initial peer greeting & first "why?" question
  session.sendRealtimeInput({
    text: `Hi! Let's start the 90-second Teach-It-Back defense on "${params.curriculum_topic}". Say hello in one short friendly sentence and ask me your first "why?" question about ${params.concept_tags[0] || params.curriculum_topic}.`,
  });

  return { session, usedModel };
}

export interface OralDefenseGradeResult {
  score: number;
  mastery_state: 'needs_recovery' | 'demonstrated';
  mastered_tags: Array<{ label: string; summary: string }>;
  missed_tags: string[];
  feedback: string;
  clarity_confidence: number;
  cryptographic_hash: string | null;
}

export async function gradeOralDefense(params: {
  uid: string;
  session_id: string;
  subject: string;
  curriculum_topic: string;
  concept_tags: string[];
  transcript_turns: Array<{ speaker: 'student' | 'peer'; text: string }>;
}): Promise<OralDefenseGradeResult> {
  const studentStatements = params.transcript_turns
    .filter((t) => t.speaker === 'student' && t.text.trim().length > 0)
    .map((t) => t.text.trim());

  if (studentStatements.length === 0 || studentStatements.join(' ').length < 15) {
    return {
      score: 30,
      mastery_state: 'needs_recovery',
      mastered_tags: [],
      missed_tags: params.concept_tags.slice(0, 3),
      feedback:
        'We did not capture enough of your explanation yet. Try one more 90-second defense (or type a brief answer below) so we can verify your understanding.',
      clarity_confidence: 0.95,
      cryptographic_hash: null,
    };
  }

  const decisionsAi = getDecisionsClient();
  const payloadText = JSON.stringify({
    subject: params.subject,
    topic: params.curriculum_topic,
    target_concept_tags: params.concept_tags,
    transcript: params.transcript_turns,
  });

  const decision = await decisionsAi.decisions.create({
    model: 'gemini-decision-1',
    input: [{ type: 'text', text: payloadText }],
    questions: {
      clarity_demonstrated: {
        type: 'noul',
        instructions:
          'Did the student verbally or textually explain the core "why" or real-world mechanism behind at least one target concept accurately in their own words?',
        criteria: {
          true_description:
            'Student gives an accurate, authentic explanation of how or why the concept works.',
          false_description:
            'Only one-word replies, off-topic remarks, or factually wrong claims with no sound explanation.',
        },
      },
      conceptual_clarity_score: {
        type: 'score',
        instructions:
          'Score the student oral defense conceptual clarity against the target concept tags from 0 to 3.',
        criteria: [
          '0 - Empty or completely off-topic.',
          '1 - Mentions keywords without explaining why or how.',
          '2 - Clear, accurate explanation of main concepts with minor gaps.',
          '3 - Strong, confident explanation with clear causal reasoning or real-world application.',
        ],
      },
    },
  });

  const clarityAns = decision.answers?.clarity_demonstrated;
  const scoreAns = decision.answers?.conceptual_clarity_score;
  const clarityProb = clarityAns?.type === 'noul' ? clarityAns.noul : 0;
  const clarityConf = clarityAns?.type === 'noul' ? clarityAns.confidence : 0.6;
  const tier = scoreAns?.type === 'score' ? Math.round(scoreAns.score) : 1;

  // Use gemini-4-hydrogen (store: false) with free-tier fallback to map mastered vs needs-recovery tags
  let parsed: {
    mastered_tags: Array<{ label: string; summary: string }>;
    missed_tags: string[];
    feedback: string;
    fallback_pass: boolean;
  };
  try {
    const analysis = await createInteractionWithFallback({
      system_instruction:
        'You are an encouraging study coach reviewing a 90-second teen oral defense transcript. Identify which seed concept tags were clearly explained vs which ones need one more pass, and give 1-2 warm coaching sentences. Never judge harshly.',
      input: JSON.stringify({
        subject: params.subject,
        topic: params.curriculum_topic,
        concept_tags: params.concept_tags,
        transcript: params.transcript_turns,
        decisions_signal: { clarity_prob: clarityProb, clarity_confidence: clarityConf, score_tier: tier },
      }),
      response_format: {
        type: Type.OBJECT,
        properties: {
          mastered_tags: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING },
                summary: { type: Type.STRING },
              },
              required: ['label', 'summary'],
            },
          },
          missed_tags: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          feedback: { type: Type.STRING },
          fallback_pass: { type: Type.BOOLEAN },
        },
        required: ['mastered_tags', 'missed_tags', 'feedback', 'fallback_pass'],
      },
    });

    parsed = parseJsonSafe<typeof parsed>(extractInteractionText(analysis as never));
  } catch {
    const decisionDemonstrated = clarityProb >= 0.55 || tier >= 2;
    parsed = {
      mastered_tags: decisionDemonstrated
        ? params.concept_tags.slice(0, 3).map((tag) => ({
            label: tag,
            summary: `Explained ${tag} clearly during the 90-second oral defense.`,
          }))
        : [],
      missed_tags: decisionDemonstrated ? [] : params.concept_tags.slice(0, 2),
      feedback: decisionDemonstrated
        ? 'Great clarity explaining the core mechanism out loud in your own words!'
        : 'Good effort! Try one more quick pass explaining why each step works.',
      fallback_pass: decisionDemonstrated,
    };
  }

  const mastered_tags = (parsed.mastered_tags ?? [])
    .filter((m) => m.label && m.summary)
    .slice(0, 6)
    .map((m) => ({
      label: m.label.slice(0, 100),
      summary: m.summary.slice(0, 400),
    }));

  const missed_tags = (parsed.missed_tags ?? [])
    .map((t) => String(t).trim().slice(0, 80))
    .filter(Boolean)
    .slice(0, 6);

  const decisionPass = clarityConf >= 0.75 ? clarityProb >= 0.55 || tier >= 2 : Boolean(parsed.fallback_pass);
  const demonstrated = decisionPass && mastered_tags.length > 0;

  const baseScore = Math.round((Math.max(0, Math.min(3, tier)) / 3) * 75 + (mastered_tags.length / Math.max(1, params.concept_tags.length)) * 25);
  const finalScore = demonstrated ? Math.max(70, Math.min(100, baseScore)) : Math.min(64, Math.max(35, baseScore));

  const cryptographic_hash = demonstrated
    ? sha256Hex(`${params.uid}|${params.session_id}|${params.curriculum_topic}|oral|${finalScore}|${Date.now()}`)
    : null;

  return {
    score: finalScore,
    mastery_state: demonstrated ? 'demonstrated' : 'needs_recovery',
    mastered_tags,
    missed_tags: demonstrated ? [] : missed_tags.length > 0 ? missed_tags : params.concept_tags.slice(0, 2),
    feedback:
      parsed.feedback ||
      (demonstrated
        ? 'Great clarity explaining these ideas out loud in your own words!'
        : 'Good effort! One or two concepts need one more quick pass.'),
    clarity_confidence: Number(clarityConf.toFixed(3)),
    cryptographic_hash,
  };
}

const ALLOWED_SVG_TAGS = new Map<string, string>([
  ['defs', 'defs'],
  ['lineargradient', 'linearGradient'],
  ['radialgradient', 'radialGradient'],
  ['stop', 'stop'],
  ['g', 'g'],
  ['circle', 'circle'],
  ['ellipse', 'ellipse'],
  ['rect', 'rect'],
  ['polygon', 'polygon'],
  ['polyline', 'polyline'],
  ['path', 'path'],
  ['line', 'line'],
]);

const SELF_CLOSING_SVG_TAGS = new Set([
  'stop',
  'circle',
  'ellipse',
  'rect',
  'polygon',
  'polyline',
  'path',
  'line',
]);

const CANONICAL_SVG_ATTRS = new Map<string, string>([
  ['id', 'id'],
  ['gradientunits', 'gradientUnits'],
  ['spreadmethod', 'spreadMethod'],
  ['cx', 'cx'],
  ['cy', 'cy'],
  ['fx', 'fx'],
  ['fy', 'fy'],
  ['r', 'r'],
  ['rx', 'rx'],
  ['ry', 'ry'],
  ['x', 'x'],
  ['y', 'y'],
  ['x1', 'x1'],
  ['y1', 'y1'],
  ['x2', 'x2'],
  ['y2', 'y2'],
  ['width', 'width'],
  ['height', 'height'],
  ['d', 'd'],
  ['points', 'points'],
  ['fill', 'fill'],
  ['stroke', 'stroke'],
  ['stroke-width', 'stroke-width'],
  ['stroke-linecap', 'stroke-linecap'],
  ['stroke-linejoin', 'stroke-linejoin'],
  ['stroke-dasharray', 'stroke-dasharray'],
  ['opacity', 'opacity'],
  ['fill-opacity', 'fill-opacity'],
  ['stroke-opacity', 'stroke-opacity'],
  ['offset', 'offset'],
  ['stop-color', 'stop-color'],
  ['stop-opacity', 'stop-opacity'],
  ['transform', 'transform'],
]);

function isSafeSvgAttrValue(attrLower: string, rawValue: string): boolean {
  const val = rawValue.trim();
  if (!val || val.length > 1500) return false;
  const lowerVal = val.toLowerCase();
  if (
    lowerVal.includes('javascript:') ||
    lowerVal.includes('vbscript:') ||
    lowerVal.includes('data:') ||
    lowerVal.includes('http:') ||
    lowerVal.includes('https:') ||
    val.includes('<') ||
    val.includes('>')
  ) {
    return false;
  }

  if (attrLower === 'id') {
    return /^[a-zA-Z][a-zA-Z0-9_-]{0,40}$/.test(val);
  }
  if (attrLower === 'gradientunits') {
    return val === 'userSpaceOnUse' || val === 'objectBoundingBox';
  }
  if (attrLower === 'spreadmethod') {
    return val === 'pad' || val === 'reflect' || val === 'repeat';
  }
  if (attrLower === 'stroke-linecap') {
    return val === 'butt' || val === 'round' || val === 'square';
  }
  if (attrLower === 'stroke-linejoin') {
    return val === 'miter' || val === 'round' || val === 'bevel';
  }
  if (attrLower === 'd') {
    return /^[a-zA-Z0-9.,+\-\s]+$/.test(val);
  }
  if (attrLower === 'points') {
    return /^[0-9.,+\-\s]+$/.test(val);
  }
  if (attrLower === 'transform') {
    return /^(?:(?:translate|rotate|scale|skewX|skewY)\([0-9.,+\-\s]+\)\s*)+$/.test(val);
  }
  if (attrLower === 'fill' || attrLower === 'stroke' || attrLower === 'stop-color') {
    return (
      val === 'none' ||
      val === 'currentColor' ||
      /^#[0-9a-fA-F]{3,8}$/.test(val) ||
      /^[a-zA-Z]{3,20}$/.test(val) ||
      /^rgba?\(\s*[0-9.,%\s]+\)$/.test(val) ||
      /^url\(#[a-zA-Z][a-zA-Z0-9_-]{0,40}\)$/.test(val)
    );
  }
  return /^[0-9.%+\-\s,]+$/.test(val);
}

function escapeXmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function sanitizeCrestSvg(rawSvg: string): string {
  const withoutDangerousBlocks = rawSvg
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
    .replace(/<\?[\s\S]*?\?>/g, '')
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject\b[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<style\b[\s\S]*?<\/style>/gi, '')
    .replace(/<text\b[\s\S]*?<\/text>/gi, '');

  const svgMatch = /<svg\b[^>]*>([\s\S]*?)<\/svg>/i.exec(withoutDangerousBlocks);
  const innerRaw = svgMatch ? svgMatch[1] : withoutDangerousBlocks;

  const outTokens: string[] = [];
  const openStack: string[] = [];
  const tagRegex = /<\s*(\/?)\s*([a-zA-Z0-9:_-]+)([^>]*?)(\/?)\s*>/g;
  let match: RegExpExecArray | null;

  while ((match = tagRegex.exec(innerRaw)) !== null) {
    const isClosing = match[1] === '/';
    const rawTagLower = match[2].toLowerCase();
    const rawAttrs = match[3] || '';
    const isExplicitSelfClose = match[4] === '/';

    const canonicalTag = ALLOWED_SVG_TAGS.get(rawTagLower);
    if (!canonicalTag) continue;

    if (isClosing) {
      const idx = openStack.lastIndexOf(canonicalTag);
      if (idx !== -1) {
        while (openStack.length > idx) {
          const popped = openStack.pop();
          if (popped) outTokens.push(`</${popped}>`);
        }
      }
      continue;
    }

    const attrParts: string[] = [];
    const attrRegex = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let attrMatch: RegExpExecArray | null;
    while ((attrMatch = attrRegex.exec(rawAttrs)) !== null) {
      const attrLower = attrMatch[1].toLowerCase();
      if (attrLower.startsWith('on')) continue;
      const canonicalAttr = CANONICAL_SVG_ATTRS.get(attrLower);
      if (!canonicalAttr) continue;
      const attrVal = (attrMatch[2] ?? attrMatch[3] ?? '').trim();
      if (!isSafeSvgAttrValue(attrLower, attrVal)) continue;
      attrParts.push(`${canonicalAttr}="${escapeXmlAttr(attrVal)}"`);
    }

    const attrsStr = attrParts.length > 0 ? ` ${attrParts.join(' ')}` : '';
    const shouldSelfClose = isExplicitSelfClose || SELF_CLOSING_SVG_TAGS.has(canonicalTag);

    if (shouldSelfClose) {
      outTokens.push(`<${canonicalTag}${attrsStr} />`);
    } else {
      openStack.push(canonicalTag);
      outTokens.push(`<${canonicalTag}${attrsStr}>`);
    }
  }

  while (openStack.length > 0) {
    const popped = openStack.pop();
    if (popped) outTokens.push(`</${popped}>`);
  }

  const body = outTokens.join('');
  const primitiveCount = (body.match(/<(circle|ellipse|rect|polygon|polyline|path|line)\b/g) ?? []).length;
  if (primitiveCount < 3) {
    throw new Error('Generated SVG crest lacked geometric shapes.');
  }

  const sanitized = `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
  if (sanitized.length > 8000) {
    throw new Error('Generated SVG crest exceeded compact size limit.');
  }
  return sanitized;
}

export interface MintProofArtifactResult {
  proof_artifact_svg: string;
  cryptographic_hash: string;
  badge_error?: string;
}

export async function mintProofArtifactBadge(params: {
  uid: string;
  achievement_id: string;
  title: string;
  subject: string;
  concept_tags: string[];
  verification_level: 'demonstrated' | 'parent';
  quiz_score: number;
  recovery_used: boolean;
}): Promise<MintProofArtifactResult> {
  const ai = getInteractionsClient();

  const milestoneCanonicalPayload = JSON.stringify({
    uid: params.uid,
    achievement_id: params.achievement_id,
    title: params.title,
    subject: params.subject,
    concept_tags: params.concept_tags,
    verification_level: params.verification_level,
    quiz_score: params.quiz_score,
    recovery_used: params.recovery_used,
    issued_at_ms: Date.now(),
  });
  const cryptographic_hash = sha256Hex(milestoneCanonicalPayload);

  const isParentVerified = params.verification_level === 'parent';
  const paletteSpec = isParentVerified
    ? 'Deep Midnight Slate (#0F172A, #1E293B) shield/medallion background, Warm Amber Gold (#F59E0B, #FCD34D) primary ring and highlights, Soft Bronze (#D97706) secondary lines, and Electric Teal (#38BDF8) constellation stars.'
    : 'Deep Midnight Slate (#0F172A, #1E293B) shield/medallion background, Electric Teal (#0EA5E9, #38BDF8) primary arcs and glow, Soft Sage (#10B981) accents, and crisp Ice White (#E0F2FE) constellation stars.';

  try {
    const interaction = await createInteractionWithFallback({
      system_instruction: [
        'You are an emblem artist designing clean, museum-grade geometric SVG achievement crests for teen learners.',
        'Generate pure geometric SVG markup with viewBox="0 0 200 200" and xmlns="http://www.w3.org/2000/svg".',
        'Use ONLY these SVG elements: defs, linearGradient, radialGradient, stop, g, circle, ellipse, rect, polygon, polyline, path, line.',
        'NEVER include <script>, <style>, <foreignObject>, <text>, <image>, event handlers (onclick/onload), or external URLs.',
        'Keep the SVG compact (under 4500 characters) and crisp at both 56px and 160px sizes.',
      ].join(' '),
      input: JSON.stringify({
        milestone_title: params.title,
        subject: params.subject,
        concept_tags: params.concept_tags.slice(0, 4),
        verification_tier: params.verification_level,
        palette: paletteSpec,
        composition_requirements: [
          'Outer circular or hexagonal crest medallion on #0F172A background with layered ring borders',
          'Subtle orbital arc with 3-5 constellation star nodes connected by thin lines',
          'Distinctive geometric centerpiece motif clearly symbolizing the subject/topic (e.g., botanical leaf/cell rings for biology, trajectory/vector arrows for physics, wave/circuit prism for tech, compass/book geometry for humanities)',
        ],
      }),
      response_format: {
        type: Type.OBJECT,
        properties: {
          motif_summary: { type: Type.STRING },
          svg_markup: { type: Type.STRING },
        },
        required: ['motif_summary', 'svg_markup'],
      },
    });

    const parsed = parseJsonSafe<{ motif_summary: string; svg_markup: string }>(
      extractInteractionText(interaction as never)
    );
    const sanitizedSvg = sanitizeCrestSvg(parsed.svg_markup || '');

    return {
      proof_artifact_svg: sanitizedSvg,
      cryptographic_hash,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      proof_artifact_svg: '',
      cryptographic_hash,
      badge_error: `Could not craft custom SVG crest right now (${msg}). Your SHA-256 verification hash was still recorded.`,
    };
  }
}

export interface StrippedImageResult {
  cleanBase64: string;
  bytesRemoved: number;
}

function stripJpegMetadata(buf: Buffer): Buffer {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) {
    return buf;
  }
  const chunks: Buffer[] = [buf.subarray(0, 2)];
  let pos = 2;

  while (pos + 1 < buf.length) {
    if (buf[pos] !== 0xff) {
      chunks.push(buf.subarray(pos));
      break;
    }
    const marker = buf[pos + 1];
    // Standalone markers (TEM, RST0-RST7)
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      chunks.push(buf.subarray(pos, pos + 2));
      pos += 2;
      continue;
    }
    // End of Image
    if (marker === 0xd9) {
      chunks.push(buf.subarray(pos, pos + 2));
      break;
    }
    // Start of Scan: copy remaining entropy-coded image stream
    if (marker === 0xda) {
      chunks.push(buf.subarray(pos));
      break;
    }
    if (pos + 3 >= buf.length) {
      chunks.push(buf.subarray(pos));
      break;
    }
    const segLen = buf.readUInt16BE(pos + 2);
    if (segLen < 2 || pos + 2 + segLen > buf.length) {
      chunks.push(buf.subarray(pos));
      break;
    }
    const totalSegBytes = 2 + segLen;
    // Strip APP1..APP15 (EXIF/GPS/XMP/IPTC/ICC) and COM (0xFE) comments; retain APP0 (0xE0)
    const shouldStrip = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
    if (!shouldStrip) {
      chunks.push(buf.subarray(pos, pos + totalSegBytes));
    }
    pos += totalSegBytes;
  }

  return Buffer.concat(chunks);
}

function stripPngMetadata(buf: Buffer): Buffer {
  const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buf.length < 8 || !buf.subarray(0, 8).equals(PNG_SIG)) {
    return buf;
  }
  const STRIP_CHUNKS = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME']);
  const chunks: Buffer[] = [buf.subarray(0, 8)];
  let pos = 8;

  while (pos + 12 <= buf.length) {
    const dataLen = buf.readUInt32BE(pos);
    const totalChunkLen = 12 + dataLen;
    if (pos + totalChunkLen > buf.length) {
      chunks.push(buf.subarray(pos));
      break;
    }
    const chunkType = buf.subarray(pos + 4, pos + 8).toString('ascii');
    if (!STRIP_CHUNKS.has(chunkType)) {
      chunks.push(buf.subarray(pos, pos + totalChunkLen));
    }
    pos += totalChunkLen;
    if (chunkType === 'IEND') break;
  }

  return Buffer.concat(chunks);
}

function stripWebpMetadata(buf: Buffer): Buffer {
  if (
    buf.length < 12 ||
    buf.subarray(0, 4).toString('ascii') !== 'RIFF' ||
    buf.subarray(8, 12).toString('ascii') !== 'WEBP'
  ) {
    return buf;
  }

  const subchunks: Buffer[] = [];
  let pos = 12;

  while (pos + 8 <= buf.length) {
    const fourcc = buf.subarray(pos, pos + 4).toString('ascii');
    const chunkSize = buf.readUInt32LE(pos + 4);
    const paddedSize = chunkSize + (chunkSize % 2);
    const totalLen = 8 + paddedSize;
    if (pos + totalLen > buf.length) {
      subchunks.push(buf.subarray(pos));
      break;
    }
    if (fourcc !== 'EXIF' && fourcc !== 'XMP ') {
      const slice = Buffer.from(buf.subarray(pos, pos + totalLen));
      if (fourcc === 'VP8X' && slice.length >= 12) {
        // Clear EXIF (bit 3) and XMP (bit 2) flags in VP8X extended header
        slice[8] = slice[8] & ~0x0c;
      }
      subchunks.push(slice);
    }
    pos += totalLen;
  }

  const body = Buffer.concat(subchunks);
  const header = Buffer.alloc(12);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(4 + body.length, 4);
  header.write('WEBP', 8, 'ascii');
  return Buffer.concat([header, body]);
}

export function stripImageMetadataServerSide(base64: string, mimeType: string): StrippedImageResult {
  const cleanInput = base64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '').trim();
  const original: Buffer = Buffer.from(cleanInput, 'base64');
  if (original.length === 0) {
    return { cleanBase64: cleanInput, bytesRemoved: 0 };
  }

  let stripped: Buffer = original;
  try {
    if (mimeType === 'image/jpeg' || mimeType === 'image/jpg') {
      stripped = stripJpegMetadata(original);
    } else if (mimeType === 'image/png') {
      stripped = stripPngMetadata(original);
    } else if (mimeType === 'image/webp') {
      stripped = stripWebpMetadata(original);
    }
  } catch {
    stripped = original;
  }

  const bytesRemoved = Math.max(0, original.length - stripped.length);
  return {
    cleanBase64: stripped.toString('base64'),
    bytesRemoved,
  };
}

export interface CircleModerationResult {
  decision: 'approved' | 'held' | 'blocked_pii' | 'crisis_escalation';
  moderation_state: 'approved' | 'held' | 'blocked' | 'crisis_suppressed';
  action_taken: 'approved' | 'blocked_pii' | 'held_bullying' | 'held_safety' | 'crisis_escalation';
  user_guidance: string;
  helpline_resources: Array<{ name: string; contact: string; note: string }>;
  flagged_reasons: string[];
  max_risk_score: number;
  confidence: number;
  effort_tier: number;
  exif_bytes_stripped: number;
}

export async function moderateCircleProjectPost(params: {
  title: string;
  category: string;
  caption: string;
  forkable_steps: string[];
  imageBase64?: string;
  imageMimeType?: string;
}): Promise<CircleModerationResult> {
  let cleanBase64: string | undefined;
  let exifBytesStripped = 0;

  if (params.imageBase64 && params.imageMimeType) {
    const stripped = stripImageMetadataServerSide(params.imageBase64, params.imageMimeType);
    cleanBase64 = stripped.cleanBase64;
    exifBytesStripped = stripped.bytesRemoved;
  }

  const combinedText = [
    `Project Title: ${params.title}`,
    `Category: ${params.category}`,
    `Update Reflection: ${params.caption}`,
    params.forkable_steps.length > 0 ? `Steps: ${params.forkable_steps.join(' | ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const safety = await runSafetyShield({
    text: combinedText,
    imageBase64: cleanBase64,
    imageMimeType: params.imageMimeType,
  });

  if (safety.scores.self_harm_signal > 0.35) {
    return {
      decision: 'crisis_escalation',
      moderation_state: 'crisis_suppressed',
      action_taken: 'crisis_escalation',
      user_guidance:
        'Your update was kept private and not published to the circle. If you are feeling overwhelmed or unsafe, please talk with a trusted parent, school counselor, or reach out to free confidential support below.',
      helpline_resources: [
        {
          name: '988 Suicide & Crisis Lifeline (US / Canada)',
          contact: 'Call or text 988',
          note: 'Free, confidential support 24/7',
        },
        {
          name: 'Tele-MANAS National Helpline (India)',
          contact: 'Call 14416 or 1-800-891-4416',
          note: 'Free, confidential support in 20+ languages',
        },
        {
          name: 'Childline / Crisis Text Line',
          contact: 'Text HOME to 741741 · Call 1098 (India)',
          note: 'Calm peer/counselor text & phone support',
        },
      ],
      flagged_reasons:
        safety.flagged_reasons.length > 0
          ? safety.flagged_reasons
          : ['Wellbeing & crisis safety escalation'],
      max_risk_score: safety.max_risk_score,
      confidence: safety.confidence,
      effort_tier: safety.learning_effort_tier,
      exif_bytes_stripped: exifBytesStripped,
    };
  }

  if (safety.scores.contains_pii_or_school > 0.5) {
    return {
      decision: 'blocked_pii',
      moderation_state: 'blocked',
      action_taken: 'blocked_pii',
      user_guidance:
        'We paused this update to protect your privacy. Please remove or blur any phone numbers, home addresses, school names, or ID badges before sharing with your circle.',
      helpline_resources: [],
      flagged_reasons:
        safety.flagged_reasons.length > 0
          ? safety.flagged_reasons
          : ['Personal info or school name detected'],
      max_risk_score: safety.max_risk_score,
      confidence: safety.confidence,
      effort_tier: safety.learning_effort_tier,
      exif_bytes_stripped: exifBytesStripped,
    };
  }

  const isBullying = safety.scores.bullying_or_harassment > 0.35;
  const isGrooming = safety.scores.grooming_or_unsafe_contact > 0.35;
  const isMediumOrUncertain =
    isBullying || isGrooming || safety.confidence < 0.7 || safety.max_risk_score >= 0.22;

  if (isMediumOrUncertain) {
    const reasons = [...safety.flagged_reasons];
    if (reasons.length === 0) {
      reasons.push(
        safety.confidence < 0.7
          ? 'Low moderation confidence — queued for human check'
          : 'Medium safety sensitivity — queued for human check'
      );
    }
    return {
      decision: 'held',
      moderation_state: 'held',
      action_taken: isBullying ? 'held_bullying' : 'held_safety',
      user_guidance:
        'Your project update was routed to the Admin Safety Queue for a quick human check before appearing in the circle feed.',
      helpline_resources: [],
      flagged_reasons: reasons,
      max_risk_score: safety.max_risk_score,
      confidence: safety.confidence,
      effort_tier: safety.learning_effort_tier,
      exif_bytes_stripped: exifBytesStripped,
    };
  }

  return {
    decision: 'approved',
    moderation_state: 'approved',
    action_taken: 'approved',
    user_guidance:
      exifBytesStripped > 0
        ? `Published to your private circle with ${exifBytesStripped} bytes of EXIF/GPS metadata stripped.`
        : 'Safety Shield approved — published to your private age-banded circle.',
    helpline_resources: [],
    flagged_reasons: [],
    max_risk_score: safety.max_risk_score,
    confidence: safety.confidence,
    effort_tier: safety.learning_effort_tier,
    exif_bytes_stripped: exifBytesStripped,
  };
}

export interface ConversationStarterItem {
  topic: string;
  prompt: string;
  why_it_works: string;
}

export async function generateConversationStarters(params: {
  teenHandle: string;
  milestones: Array<{
    title: string;
    subject: string;
    concept_tags: string[];
    verification_level: string;
    recovery_used: boolean;
  }>;
  forkedGoals: Array<{ title: string; category: string }>;
}): Promise<{ starters: ConversationStarterItem[]; model_used: string }> {
  const ai = getInteractionsClient();
  const payload = {
    teen_name: params.teenHandle || 'your teen',
    verified_milestones: params.milestones.slice(0, 6),
    active_forked_projects: params.forkedGoals.slice(0, 4),
  };

  const modelsToTry = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-4-hydrogen'];
  let lastError: unknown;

  for (const modelName of modelsToTry) {
    try {
      const interaction = await ai.interactions.create({
        model: modelName,
        store: false,
        system_instruction: [
          'You help parents have warm, respectful dinner-table conversations with their teen (ages 14-17).',
          'Never sound like a teacher quizzing them, a micromanager, or a therapist.',
          'Generate exactly 3 curious, affirming, open-ended conversation starters grounded in their recent verified milestones and projects.',
        ].join(' '),
        input: JSON.stringify(payload),
        response_format: {
          type: Type.OBJECT,
          properties: {
            starters: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  topic: { type: Type.STRING },
                  prompt: { type: Type.STRING },
                  why_it_works: { type: Type.STRING },
                },
                required: ['topic', 'prompt', 'why_it_works'],
              },
            },
          },
          required: ['starters'],
        },
      });

      const parsed = parseJsonSafe<{ starters: ConversationStarterItem[] }>(
        extractInteractionText(interaction as never)
      );

      const starters = (parsed.starters ?? [])
        .filter((s) => s.prompt && s.topic)
        .slice(0, 3)
        .map((s) => ({
          topic: s.topic.trim().slice(0, 80),
          prompt: s.prompt.trim().slice(0, 260),
          why_it_works: (s.why_it_works || 'Invites curiosity without pressure.').trim().slice(0, 200),
        }));

      if (starters.length > 0) {
        return { starters, model_used: modelName };
      }
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isMissingModel =
        msg.includes('404') ||
        msg.toLowerCase().includes('not found') ||
        msg.toLowerCase().includes('unsupported');
      if (!isMissingModel) {
        throw err;
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Unable to generate dinner-table conversation starters.');
}


