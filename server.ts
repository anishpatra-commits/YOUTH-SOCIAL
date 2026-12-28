import dotenv from 'dotenv';
import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

dotenv.config({ path: '.env' });
dotenv.config({ path: '.env.local', override: true });
import { WebSocketServer } from 'ws';
import {
  connectLiveOralDefenseSession,
  embedMasteredConcepts,
  extractConceptsForOralDefense,
  forkProjectPath,
  generateConversationStarters,
  generateStudyAssessment,
  gradeOralDefense,
  gradeStudyAssessment,
  mintProofArtifactBadge,
  moderateCircleProjectPost,
  runSafetyShield,
} from './src/server/geminiService.ts';
import {
  reconcileAndGetUserStats,
  recordVerifiedProofEvent,
  syncUserPortfolioStats,
} from './src/server/statsService.ts';
import {
  respondToLinkRequest,
  sendVerificationOtp,
  verifyOtpAndCreateLink,
} from './src/server/linkService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface FirebaseClientConfig {
  apiKey?: string;
  projectId?: string;
}

function loadFirebaseConfig(): FirebaseClientConfig {
  const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (!fs.existsSync(configPath)) {
    return {};
  }
  try {
    return JSON.parse(fs.readFileSync(configPath, 'utf8')) as FirebaseClientConfig;
  } catch {
    return {};
  }
}

const firebaseConfig = loadFirebaseConfig();

interface VerifiedAuthUser {
  uid: string;
  emailVerified: boolean;
  idToken: string;
}

async function verifyFirebaseBearerToken(authHeader: string | undefined): Promise<VerifiedAuthUser> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new Error('UNAUTHORIZED: Missing Bearer token.');
  }
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken || idToken.length > 8192) {
    throw new Error('UNAUTHORIZED: Invalid token format.');
  }
  if (!firebaseConfig.apiKey) {
    throw new Error('SERVER_CONFIG: Firebase client config is missing.');
  }

  const resp = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    }
  );

  if (!resp.ok) {
    throw new Error('UNAUTHORIZED: Session expired or invalid.');
  }

  const data = (await resp.json()) as {
    users?: Array<{ localId?: string; emailVerified?: boolean }>;
  };
  const user = data.users?.[0];
  if (!user?.localId) {
    throw new Error('UNAUTHORIZED: User account not found.');
  }

  return {
    uid: user.localId,
    emailVerified: Boolean(user.emailVerified),
    idToken,
  };
}

const ALLOWED_UPLOAD_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

export interface ProofCraftServerOptions {
  attachVite?: boolean;
  serveStatic?: boolean;
}

export async function createProofCraftServer(options: ProofCraftServerOptions = {}) {
  const {
    attachVite = process.env.NODE_ENV !== 'production',
    serveStatic = process.env.NODE_ENV === 'production',
  } = options;
  const app = express();
  app.use(express.json({ limit: '12mb' }));

  app.get('/favicon.ico', (_req, res) => {
    res.status(204).end();
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'proofcraft-api',
      version: '2.1.0',
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      smtpConfigured: Boolean(process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim()),
      timestamp: new Date().toISOString(),
    });
  });

  app.post('/api/study-proof/generate', async (req, res) => {
    try {
      await verifyFirebaseBearerToken(req.headers.authorization);

      const { subject, difficulty, notesText, fileBase64, fileMimeType } = req.body as {
        subject?: unknown;
        difficulty?: unknown;
        notesText?: unknown;
        fileBase64?: unknown;
        fileMimeType?: unknown;
      };

      if (typeof subject !== 'string' || !subject.trim() || subject.trim().length > 80) {
        res.status(400).json({ error: 'Please provide a valid subject (1–80 characters).' });
        return;
      }

      const validDifficulty =
        difficulty === 'beginner' ||
        difficulty === 'intermediate' ||
        difficulty === 'advanced' ||
        difficulty === 'exam_prep'
          ? difficulty
          : 'intermediate';

      const cleanNotes = typeof notesText === 'string' ? notesText.trim().slice(0, 20000) : '';
      const cleanBase64 = typeof fileBase64 === 'string' ? fileBase64.trim() : '';
      const cleanMime = typeof fileMimeType === 'string' ? fileMimeType.trim() : '';

      if (!cleanNotes && !cleanBase64) {
        res.status(400).json({ error: 'Paste study notes or upload a photo/PDF to generate a quiz.' });
        return;
      }
      if (cleanNotes && !cleanBase64 && cleanNotes.length < 30) {
        res.status(400).json({ error: 'Please paste at least 30 characters of study notes so the quiz stays grounded.' });
        return;
      }
      if (cleanBase64) {
        if (!ALLOWED_UPLOAD_MIMES.has(cleanMime)) {
          res.status(400).json({ error: 'Unsupported file type. Upload a JPG, PNG, WebP image, or PDF.' });
          return;
        }
        if (cleanBase64.length > 10_000_000) {
          res.status(400).json({ error: 'Uploaded file is too large (max ~7 MB).' });
          return;
        }
      }

      if (cleanNotes || (cleanBase64 && cleanMime.startsWith('image/'))) {
        const safety = await runSafetyShield({
          text: cleanNotes,
          imageBase64: cleanMime.startsWith('image/') ? cleanBase64 : undefined,
          imageMimeType: cleanMime.startsWith('image/') ? cleanMime : undefined,
        });
        if (!safety.approved) {
          res.status(422).json({
            error: safety.user_guidance,
            safety,
          });
          return;
        }
      }

      const assessment = await generateStudyAssessment({
        subject: subject.trim(),
        difficulty: validDifficulty,
        notesText: cleanNotes || undefined,
        fileBase64: cleanBase64 || undefined,
        fileMimeType: cleanMime || undefined,
      });

      res.json(assessment);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to generate Study Proof quiz.';
      const status = message.startsWith('UNAUTHORIZED') ? 401 : 500;
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/study-proof/extract-concepts', async (req, res) => {
    try {
      await verifyFirebaseBearerToken(req.headers.authorization);

      const { subject, difficulty, notesText, fileBase64, fileMimeType } = req.body as {
        subject?: unknown;
        difficulty?: unknown;
        notesText?: unknown;
        fileBase64?: unknown;
        fileMimeType?: unknown;
      };

      if (typeof subject !== 'string' || !subject.trim() || subject.trim().length > 80) {
        res.status(400).json({ error: 'Please provide a valid subject (1–80 characters).' });
        return;
      }

      const validDifficulty =
        difficulty === 'beginner' ||
        difficulty === 'intermediate' ||
        difficulty === 'advanced' ||
        difficulty === 'exam_prep'
          ? difficulty
          : 'intermediate';

      const cleanNotes = typeof notesText === 'string' ? notesText.trim().slice(0, 20000) : '';
      const cleanBase64 = typeof fileBase64 === 'string' ? fileBase64.trim() : '';
      const cleanMime = typeof fileMimeType === 'string' ? fileMimeType.trim() : '';

      if (!cleanNotes && !cleanBase64) {
        res.status(400).json({ error: 'Paste study notes or upload a photo/PDF before starting Live Oral Defense.' });
        return;
      }
      if (cleanNotes && !cleanBase64 && cleanNotes.length < 30) {
        res.status(400).json({ error: 'Please paste at least 30 characters of study notes first.' });
        return;
      }
      if (cleanBase64 && (!ALLOWED_UPLOAD_MIMES.has(cleanMime) || cleanBase64.length > 10_000_000)) {
        res.status(400).json({ error: 'Invalid or oversized upload file.' });
        return;
      }

      if (cleanNotes || (cleanBase64 && cleanMime.startsWith('image/'))) {
        const safety = await runSafetyShield({
          text: cleanNotes,
          imageBase64: cleanMime.startsWith('image/') ? cleanBase64 : undefined,
          imageMimeType: cleanMime.startsWith('image/') ? cleanMime : undefined,
        });
        if (!safety.approved) {
          res.status(422).json({ error: safety.user_guidance, safety });
          return;
        }
      }

      const extracted = await extractConceptsForOralDefense({
        subject: subject.trim(),
        difficulty: validDifficulty,
        notesText: cleanNotes || undefined,
        fileBase64: cleanBase64 || undefined,
        fileMimeType: cleanMime || undefined,
      });

      res.json(extracted);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to extract concepts.';
      const status = message.startsWith('UNAUTHORIZED') ? 401 : 500;
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/study-proof/grade', async (req, res) => {
    try {
      const authUser = await verifyFirebaseBearerToken(req.headers.authorization);

      const { assessment_id, subject, curriculum_topic, questions, answers, is_recovery } = req.body as {
        assessment_id?: unknown;
        subject?: unknown;
        curriculum_topic?: unknown;
        questions?: unknown;
        answers?: unknown;
        is_recovery?: unknown;
      };

      if (
        typeof assessment_id !== 'string' ||
        typeof subject !== 'string' ||
        typeof curriculum_topic !== 'string' ||
        !Array.isArray(questions) ||
        questions.length === 0 ||
        typeof answers !== 'object' ||
        answers === null
      ) {
        res.status(400).json({ error: 'Invalid quiz submission payload.' });
        return;
      }

      const result = await gradeStudyAssessment({
        uid: authUser.uid,
        assessment_id,
        subject,
        curriculum_topic,
        questions,
        answers: answers as Record<string, string>,
        is_recovery: Boolean(is_recovery),
      });

      if (result.mastery_state === 'demonstrated') {
        const distinctConceptCount = new Set(
          questions
            .map((q) =>
              typeof q === 'object' && q !== null && typeof (q as { concept_tag?: unknown }).concept_tag === 'string'
                ? (q as { concept_tag: string }).concept_tag.trim()
                : ''
            )
            .filter(Boolean)
        ).size;
        await recordVerifiedProofEvent({
          idToken: authUser.idToken,
          uid: authUser.uid,
          eventType: 'quiz',
          eventId: `quiz_${assessment_id}`,
          isRecovery: Boolean(is_recovery),
          sessionId: assessment_id,
          conceptsMasteredDelta: distinctConceptCount,
        }).catch((err) => {
          console.error('Non-blocking quiz streak sync error:', err);
        });
      }

      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to grade Study Proof quiz.';
      const status = message.startsWith('UNAUTHORIZED') ? 401 : 500;
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/study-proof/oral-grade', async (req, res) => {
    try {
      const authUser = await verifyFirebaseBearerToken(req.headers.authorization);

      const { session_id, subject, curriculum_topic, concept_tags, transcript_turns } = req.body as {
        session_id?: unknown;
        subject?: unknown;
        curriculum_topic?: unknown;
        concept_tags?: unknown;
        transcript_turns?: unknown;
      };

      if (
        typeof session_id !== 'string' ||
        typeof subject !== 'string' ||
        typeof curriculum_topic !== 'string' ||
        !Array.isArray(concept_tags) ||
        !Array.isArray(transcript_turns)
      ) {
        res.status(400).json({ error: 'Invalid oral defense transcript payload.' });
        return;
      }

      const cleanTags = concept_tags
        .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
        .slice(0, 8);

      const cleanTurns = transcript_turns
        .filter(
          (t): t is { speaker: 'student' | 'peer'; text: string } =>
            typeof t === 'object' &&
            t !== null &&
            ((t as { speaker?: unknown }).speaker === 'student' ||
              (t as { speaker?: unknown }).speaker === 'peer') &&
            typeof (t as { text?: unknown }).text === 'string'
        )
        .map((t) => ({ speaker: t.speaker, text: t.text.slice(0, 1500) }))
        .slice(0, 60);

      const result = await gradeOralDefense({
        uid: authUser.uid,
        session_id,
        subject: subject.trim().slice(0, 80),
        curriculum_topic: curriculum_topic.trim().slice(0, 140),
        concept_tags: cleanTags.length > 0 ? cleanTags : [curriculum_topic.trim().slice(0, 80)],
        transcript_turns: cleanTurns,
      });

      if (result.mastery_state === 'demonstrated') {
        await recordVerifiedProofEvent({
          idToken: authUser.idToken,
          uid: authUser.uid,
          eventType: 'live_oral',
          eventId: `oral_${session_id}`,
          sessionId: session_id,
          conceptsMasteredDelta: result.mastered_tags.length || cleanTags.length,
        }).catch((err) => {
          console.error('Non-blocking oral streak sync error:', err);
        });
      }

      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to grade Live Oral Defense.';
      const status = message.startsWith('UNAUTHORIZED') ? 401 : 500;
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/achievements/mint-badge', async (req, res) => {
    try {
      const authUser = await verifyFirebaseBearerToken(req.headers.authorization);

      const {
        achievement_id,
        title,
        subject,
        concept_tags,
        verification_level,
        quiz_score,
        recovery_used,
      } = req.body as {
        achievement_id?: unknown;
        title?: unknown;
        subject?: unknown;
        concept_tags?: unknown;
        verification_level?: unknown;
        quiz_score?: unknown;
        recovery_used?: unknown;
      };

      if (
        typeof achievement_id !== 'string' ||
        !achievement_id.trim() ||
        typeof title !== 'string' ||
        !title.trim() ||
        typeof subject !== 'string' ||
        !subject.trim()
      ) {
        res.status(400).json({ error: 'Achievement details are required to mint a Proof Artifact crest.' });
        return;
      }

      const validLevel = verification_level === 'parent' ? 'parent' : 'demonstrated';
      const cleanTags = Array.isArray(concept_tags)
        ? concept_tags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0).slice(0, 8)
        : [subject.trim()];

      const minted = await mintProofArtifactBadge({
        uid: authUser.uid,
        achievement_id: achievement_id.trim().slice(0, 100),
        title: title.trim().slice(0, 140),
        subject: subject.trim().slice(0, 80),
        concept_tags: cleanTags,
        verification_level: validLevel,
        quiz_score: typeof quiz_score === 'number' ? Math.max(0, Math.min(100, Math.round(quiz_score))) : 80,
        recovery_used: Boolean(recovery_used),
      });

      res.json(minted);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to mint Proof Artifact badge.';
      const status = message.startsWith('UNAUTHORIZED') ? 401 : 500;
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/safety/check', async (req, res) => {
    try {
      await verifyFirebaseBearerToken(req.headers.authorization);

      const { title, text } = req.body as {
        title?: unknown;
        text?: unknown;
      };

      const combinedText = [
        typeof title === 'string' ? title.trim() : '',
        typeof text === 'string' ? text.trim() : '',
      ]
        .filter(Boolean)
        .join('\n\n');

      if (!combinedText || combinedText.length > 4000) {
        res.status(400).json({ error: 'Please provide reflection text (1–4000 characters).' });
        return;
      }

      const safety = await runSafetyShield({ text: combinedText });
      res.json(safety);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Safety check failed.';
      const status = message.startsWith('UNAUTHORIZED') ? 401 : 500;
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/discover/fork', async (req, res) => {
    try {
      await verifyFirebaseBearerToken(req.headers.authorization);

      const {
        project_title,
        category,
        summary,
        base_steps,
        skill_level,
        tools_budget,
      } = req.body as {
        project_title?: unknown;
        category?: unknown;
        summary?: unknown;
        base_steps?: unknown;
        skill_level?: unknown;
        tools_budget?: unknown;
      };

      if (
        typeof project_title !== 'string' ||
        !project_title.trim() ||
        typeof category !== 'string' ||
        typeof summary !== 'string' ||
        !Array.isArray(base_steps) ||
        typeof tools_budget !== 'string' ||
        !tools_budget.trim()
      ) {
        res.status(400).json({ error: 'Please enter your available tools or budget to fork this path.' });
        return;
      }

      const validSkill =
        skill_level === 'beginner' || skill_level === 'intermediate' || skill_level === 'advanced'
          ? skill_level
          : 'beginner';

      const safety = await runSafetyShield({ text: tools_budget.trim().slice(0, 300) });
      if (!safety.approved) {
        res.status(422).json({ error: safety.user_guidance, safety });
        return;
      }

      const forked = await forkProjectPath({
        project_title: project_title.trim().slice(0, 140),
        category: category.trim().slice(0, 60),
        summary: summary.trim().slice(0, 500),
        base_steps: base_steps.filter((s): s is string => typeof s === 'string').slice(0, 8),
        skill_level: validSkill,
        tools_budget: tools_budget.trim().slice(0, 200),
      });

      res.json(forked);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to fork project path.';
      const status = message.startsWith('UNAUTHORIZED') ? 401 : 500;
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/constellation/embed', async (req, res) => {
    try {
      await verifyFirebaseBearerToken(req.headers.authorization);

      const { subject, curriculum_topic, concepts } = req.body as {
        subject?: unknown;
        curriculum_topic?: unknown;
        concepts?: unknown;
      };

      if (
        typeof subject !== 'string' ||
        !subject.trim() ||
        typeof curriculum_topic !== 'string' ||
        !Array.isArray(concepts) ||
        concepts.length === 0
      ) {
        res.status(400).json({ error: 'Valid subject, topic, and mastered concepts are required.' });
        return;
      }

      const cleanConcepts = concepts
        .filter(
          (c): c is { label: string; summary: string } =>
            typeof c === 'object' &&
            c !== null &&
            typeof (c as { label?: unknown }).label === 'string' &&
            typeof (c as { summary?: unknown }).summary === 'string'
        )
        .slice(0, 8);

      if (cleanConcepts.length === 0) {
        res.status(400).json({ error: 'No valid concepts supplied for embedding.' });
        return;
      }

      const embeddings = await embedMasteredConcepts({
        subject: subject.trim().slice(0, 80),
        curriculum_topic: curriculum_topic.trim().slice(0, 140),
        concepts: cleanConcepts,
      });

      res.json({ embeddings });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to embed concepts.';
      const status = message.startsWith('UNAUTHORIZED') ? 401 : 500;
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/circles/moderate', async (req, res) => {
    try {
      await verifyFirebaseBearerToken(req.headers.authorization);

      const { title, category, caption, forkable_steps, imageBase64, imageMimeType } = req.body as {
        title?: unknown;
        category?: unknown;
        caption?: unknown;
        forkable_steps?: unknown;
        imageBase64?: unknown;
        imageMimeType?: unknown;
      };

      if (typeof title !== 'string' || !title.trim() || title.trim().length > 140) {
        res.status(400).json({ error: 'Please provide a project title (1–140 characters).' });
        return;
      }
      if (typeof category !== 'string' || !category.trim() || category.trim().length > 60) {
        res.status(400).json({ error: 'Please select a valid category.' });
        return;
      }
      if (typeof caption !== 'string' || caption.trim().length < 10 || caption.trim().length > 1200) {
        res.status(400).json({ error: 'Please write a short project update (10–1200 characters).' });
        return;
      }

      const cleanSteps = Array.isArray(forkable_steps)
        ? forkable_steps
            .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
            .map((s) => s.trim().slice(0, 120))
            .slice(0, 6)
        : ['Plan the setup', 'Build & test prototype'];

      const cleanBase64 = typeof imageBase64 === 'string' ? imageBase64.trim() : '';
      const cleanMime = typeof imageMimeType === 'string' ? imageMimeType.trim() : '';

      if (cleanBase64) {
        if (!cleanMime.startsWith('image/') || !ALLOWED_UPLOAD_MIMES.has(cleanMime)) {
          res.status(400).json({ error: 'Unsupported image format. Upload JPG, PNG, or WebP.' });
          return;
        }
        if (cleanBase64.length > 8_000_000) {
          res.status(400).json({ error: 'Image is too large (max ~5 MB).' });
          return;
        }
      }

      const result = await moderateCircleProjectPost({
        title: title.trim(),
        category: category.trim(),
        caption: caption.trim(),
        forkable_steps: cleanSteps.length > 0 ? cleanSteps : ['Document build steps'],
        imageBase64: cleanBase64 || undefined,
        imageMimeType: cleanMime || undefined,
      });

      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to run circle moderation.';
      const status = message.startsWith('UNAUTHORIZED') ? 401 : 500;
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/parent/conversation-starters', async (req, res) => {
    try {
      await verifyFirebaseBearerToken(req.headers.authorization);

      const { teen_handle, milestones, forked_goals } = req.body as {
        teen_handle?: unknown;
        milestones?: unknown;
        forked_goals?: unknown;
      };

      const safeMilestones = Array.isArray(milestones)
        ? milestones
            .filter((m): m is Record<string, unknown> => typeof m === 'object' && m !== null)
            .slice(0, 8)
            .map((m) => ({
              title: typeof m.title === 'string' ? m.title.slice(0, 140) : 'Verified Milestone',
              subject: typeof m.subject === 'string' ? m.subject.slice(0, 80) : 'Learning',
              concept_tags: Array.isArray(m.concept_tags)
                ? m.concept_tags.filter((t): t is string => typeof t === 'string').slice(0, 6)
                : [],
              verification_level:
                typeof m.verification_level === 'string' ? m.verification_level : 'demonstrated',
              recovery_used: Boolean(m.recovery_used),
            }))
        : [];

      const safeGoals = Array.isArray(forked_goals)
        ? forked_goals
            .filter((g): g is Record<string, unknown> => typeof g === 'object' && g !== null)
            .slice(0, 6)
            .map((g) => ({
              title: typeof g.title === 'string' ? g.title.slice(0, 140) : 'Project Goal',
              category: typeof g.category === 'string' ? g.category.slice(0, 60) : 'Project',
            }))
        : [];

      if (safeMilestones.length === 0 && safeGoals.length === 0) {
        res.status(400).json({
          error: 'Complete at least one Study Proof milestone or Forked Path first to generate tailored starters.',
        });
        return;
      }

      const result = await generateConversationStarters({
        teenHandle: typeof teen_handle === 'string' ? teen_handle.trim().slice(0, 60) : 'your teen',
        milestones: safeMilestones,
        forkedGoals: safeGoals,
      });

      res.json(result);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Failed to generate dinner-table starters.';
      const status = message.startsWith('UNAUTHORIZED') ? 401 : 500;
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/stats/reconcile', async (req, res) => {
    try {
      const authUser = await verifyFirebaseBearerToken(req.headers.authorization);
      const stats = await reconcileAndGetUserStats({
        idToken: authUser.idToken,
        uid: authUser.uid,
      });
      res.json({ stats });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to reconcile stats.';
      const status = message.startsWith('UNAUTHORIZED') ? 401 : 500;
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/stats/sync-portfolio', async (req, res) => {
    try {
      const authUser = await verifyFirebaseBearerToken(req.headers.authorization);
      const stats = await syncUserPortfolioStats({
        idToken: authUser.idToken,
        uid: authUser.uid,
      });
      res.json({ stats });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to sync portfolio stats.';
      const status = message.startsWith('UNAUTHORIZED') ? 401 : 500;
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/stats/coop-sprint-complete', async (req, res) => {
    try {
      const authUser = await verifyFirebaseBearerToken(req.headers.authorization);
      const { room_id, circle_id } = req.body as {
        room_id?: unknown;
        circle_id?: unknown;
      };
      if (typeof room_id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(room_id)) {
        res.status(400).json({ error: 'Valid room_id is required.' });
        return;
      }
      const cleanCircleId =
        typeof circle_id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(circle_id)
          ? circle_id
          : undefined;

      const out = await recordVerifiedProofEvent({
        idToken: authUser.idToken,
        uid: authUser.uid,
        eventType: 'coop_sprint',
        eventId: `coop_${room_id}`,
        coopRoomId: room_id,
        circleId: cleanCircleId,
      });
      res.json(out);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to verify Co-Op sprint.';
      const status = message.startsWith('UNAUTHORIZED')
        ? 401
        : message.startsWith('FORBIDDEN')
        ? 403
        : message.startsWith('PRECONDITION_FAILED')
        ? 409
        : message.startsWith('BAD_REQUEST')
        ? 400
        : 500;
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/stats/parent-verified', async (req, res) => {
    try {
      const authUser = await verifyFirebaseBearerToken(req.headers.authorization);
      const { achievement_id, teen_uid } = req.body as {
        achievement_id?: unknown;
        teen_uid?: unknown;
      };
      if (typeof achievement_id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(achievement_id)) {
        res.status(400).json({ error: 'Valid achievement_id is required.' });
        return;
      }
      const cleanTeenUid =
        typeof teen_uid === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(teen_uid)
          ? teen_uid
          : undefined;

      const out = await recordVerifiedProofEvent({
        idToken: authUser.idToken,
        uid: authUser.uid,
        teenUid: cleanTeenUid,
        eventType: 'parent_verified',
        eventId: `parent_${achievement_id}`,
        achievementId: achievement_id,
      });
      res.json(out);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to verify parent milestone stat.';
      const status = message.startsWith('UNAUTHORIZED')
        ? 401
        : message.startsWith('FORBIDDEN')
        ? 403
        : message.startsWith('PRECONDITION_FAILED')
        ? 409
        : message.startsWith('BAD_REQUEST')
        ? 400
        : 500;
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/links/send-code', async (req, res) => {
    try {
      const authUser = await verifyFirebaseBearerToken(req.headers.authorization);
      const { student_identifier } = req.body as { student_identifier?: unknown };
      if (typeof student_identifier !== 'string' || !student_identifier.trim()) {
        res.status(400).json({ error: 'Enter the student email address or @id_name.' });
        return;
      }
      const result = await sendVerificationOtp({
        idToken: authUser.idToken,
        callerUid: authUser.uid,
        studentIdentifier: student_identifier,
      });
      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to send verification code.';
      const status = message.startsWith('UNAUTHORIZED')
        ? 401
        : message.startsWith('FORBIDDEN')
        ? 403
        : message.startsWith('NOT_FOUND')
        ? 404
        : message.startsWith('CONFLICT')
        ? 409
        : message.startsWith('BAD_REQUEST')
        ? 400
        : 500;
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/links/verify-code', async (req, res) => {
    try {
      const authUser = await verifyFirebaseBearerToken(req.headers.authorization);
      const { request_id, code } = req.body as { request_id?: unknown; code?: unknown };
      if (typeof request_id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(request_id)) {
        res.status(400).json({ error: 'Valid request_id is required.' });
        return;
      }
      if (typeof code !== 'string' || !/^\d{6}$/.test(code.trim())) {
        res.status(400).json({ error: 'Enter the 6-digit verification code.' });
        return;
      }
      const result = await verifyOtpAndCreateLink({
        idToken: authUser.idToken,
        callerUid: authUser.uid,
        requestId: request_id,
        code: code.trim(),
      });
      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to verify 6-digit code.';
      const status = message.startsWith('UNAUTHORIZED')
        ? 401
        : message.startsWith('FORBIDDEN')
        ? 403
        : message.startsWith('NOT_FOUND')
        ? 404
        : message.startsWith('PRECONDITION_FAILED')
        ? 409
        : message.startsWith('BAD_REQUEST')
        ? 400
        : 500;
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/links/respond', async (req, res) => {
    try {
      const authUser = await verifyFirebaseBearerToken(req.headers.authorization);
      const { request_id, decision } = req.body as { request_id?: unknown; decision?: unknown };
      if (typeof request_id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(request_id)) {
        res.status(400).json({ error: 'Valid request_id is required.' });
        return;
      }
      if (decision !== 'confirm' && decision !== 'reject') {
        res.status(400).json({ error: 'Decision must be confirm or reject.' });
        return;
      }
      const result = await respondToLinkRequest({
        idToken: authUser.idToken,
        callerUid: authUser.uid,
        requestId: request_id,
        decision,
      });
      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to process link request.';
      const status = message.startsWith('UNAUTHORIZED')
        ? 401
        : message.startsWith('FORBIDDEN')
        ? 403
        : message.startsWith('NOT_FOUND')
        ? 404
        : message.startsWith('PRECONDITION_FAILED')
        ? 409
        : message.startsWith('BAD_REQUEST')
        ? 400
        : 500;
      res.status(status).json({ error: message });
    }
  });

  if (attachVite) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (serveStatic) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        next();
        return;
      }
      if (req.path.startsWith('/api/') || req.path.startsWith('/ws/')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const pathname = (request.url || '').split('?')[0];
    if (pathname === '/ws/live-defense') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else {
      socket.destroy();
    }
  });

  wss.on('connection', (clientWs) => {
    let liveSession: {
      sendRealtimeInput: (input: { audio?: { data: string; mimeType: string }; text?: string }) => void;
      close: () => void;
    } | null = null;
    let closed = false;

    const safeSend = (payload: unknown) => {
      if (!closed && clientWs.readyState === 1) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    clientWs.on('message', async (rawData) => {
      try {
        const msg = JSON.parse(rawData.toString()) as {
          type?: string;
          token?: string;
          subject?: string;
          curriculum_topic?: string;
          concept_tags?: string[];
          data?: string;
          text?: string;
        };

        if (msg.type === 'init') {
          if (liveSession) return;
          if (!msg.token) {
            safeSend({ type: 'error', message: 'Authentication required to open Live Oral Defense.' });
            clientWs.close(4001, 'Unauthorized');
            return;
          }
          await verifyFirebaseBearerToken(`Bearer ${msg.token}`);

          const subject = typeof msg.subject === 'string' && msg.subject.trim() ? msg.subject.trim().slice(0, 80) : 'Study Topic';
          const topic = typeof msg.curriculum_topic === 'string' && msg.curriculum_topic.trim() ? msg.curriculum_topic.trim().slice(0, 140) : subject;
          const tags = Array.isArray(msg.concept_tags)
            ? msg.concept_tags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0).slice(0, 8)
            : [topic];

          const { session, usedModel } = await connectLiveOralDefenseSession({
            subject,
            curriculum_topic: topic,
            concept_tags: tags,
            onAudioChunk: (data) => safeSend({ type: 'audio', data }),
            onInputTranscript: (text) => safeSend({ type: 'inputTranscript', text }),
            onOutputTranscript: (text) => safeSend({ type: 'outputTranscript', text }),
            onInterrupted: () => safeSend({ type: 'interrupted' }),
            onTurnComplete: () => safeSend({ type: 'turnComplete' }),
            onError: (message) => safeSend({ type: 'error', message }),
            onClose: () => safeSend({ type: 'sessionClosed' }),
          });

          liveSession = session;
          safeSend({ type: 'ready', model: usedModel });
          return;
        }

        if (!liveSession) return;

        if (msg.type === 'audio' && typeof msg.data === 'string' && msg.data.length > 0) {
          liveSession.sendRealtimeInput({
            audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.type === 'text' && typeof msg.text === 'string' && msg.text.trim().length > 0) {
          liveSession.sendRealtimeInput({
            text: msg.text.trim().slice(0, 1000),
          });
        } else if (msg.type === 'stop') {
          try {
            liveSession.close();
          } catch {
            // ignore
          }
          liveSession = null;
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Live Oral Defense connection failed.';
        safeSend({ type: 'error', message });
      }
    });

    clientWs.on('close', () => {
      closed = true;
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // ignore
        }
        liveSession = null;
      }
    });
  });

  return { app, server, wss };
}

async function startServer() {
  const { server } = await createProofCraftServer();
  const PORT = Number(process.env.PORT) || 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`ProofCraft server running on http://0.0.0.0:${PORT}`);
  });
}

const isEntryModule = Boolean(process.argv[1] && path.resolve(process.argv[1]) === __filename);

if (isEntryModule) {
  startServer().catch((err) => {
    console.error('Fatal server startup error:', err);
    process.exit(1);
  });
}
