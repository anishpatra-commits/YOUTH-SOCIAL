import crypto from 'node:crypto';
import { GoogleGenAI, Type } from '@google/genai';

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
    httpOptions: {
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
    inputBlocks.push({
      type: 'image',
      data: params.imageBase64,
      mime_type: params.imageMimeType,
      resolution: 'medium',
    });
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
    if (params.fileMimeType === 'application/pdf') {
      inputBlocks.push({
        type: 'document',
        data: params.fileBase64,
        mime_type: 'application/pdf',
      });
    } else if (params.fileMimeType.startsWith('image/')) {
      inputBlocks.push({
        type: 'image',
        data: params.fileBase64,
        mime_type: params.fileMimeType,
      });
    }
  }

  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    store: false,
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
    const ai = getInteractionsClient();
    const fallback = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      store: false,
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
  const ai = getInteractionsClient();
  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    store: false,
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
  const ai = getInteractionsClient();

  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    store: false,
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

