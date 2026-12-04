import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  embedMasteredConcepts,
  forkProjectPath,
  generateStudyAssessment,
  gradeStudyAssessment,
  runSafetyShield,
} from './src/server/geminiService.ts';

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
  };
}

const ALLOWED_UPLOAD_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '12mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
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

      // Run Decisions API Safety Shield on uploaded text/image before generating quiz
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

      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to grade Study Proof quiz.';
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

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ProofCraft server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
