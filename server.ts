import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = process.env.NODE_ENV === 'production' ? Number(process.env.PORT || 3000) : 3000;
const MODEL_NAME = 'gemini-helium';

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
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

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err || 'Upstream Gemini request failed');
  if (/API_KEY_INVALID|PERMISSION_DENIED|\b403\b/i.test(raw)) {
    return {
      status: 403,
      message: 'API key is invalid or unauthorized. Please check Settings > Secrets.',
    };
  }
  if (/RESOURCE_EXHAUSTED|\b429\b/i.test(raw)) {
    return {
      status: 429,
      message: 'API quota reached. Wait a moment or check Settings > Secrets.',
    };
  }
  return {
    status: 502,
    message: raw,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Personalized Dive Log — Scientist's journal entry at finale or ascent
  app.post('/api/dive-log', async (req, res) => {
    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured in Settings > Secrets.' });
      return;
    }

    const body = req.body as {
      maxDepth?: number;
      durationSeconds?: number;
      visitedCreatures?: string[];
    };

    const maxDepth = Math.round(Number(body.maxDepth || 0));
    const durationSeconds = Math.max(1, Math.round(Number(body.durationSeconds || 60)));
    const visited = Array.isArray(body.visitedCreatures) ? body.visitedCreatures : [];

    try {
      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        input: `Write a concise, evocative 1-paragraph oceanographic expedition journal entry (80-110 words) summarizing a real dive with these exact metrics: maximum depth ${maxDepth} m, dive duration ${durationSeconds} seconds, specimens inspected: ${
          visited.length ? visited.join(', ') : 'open water column observation'
        }. Tone: quiet scientific awe, nature-documentary field log. Do not invent any extra species that were not listed.`,
        store: false,
      });

      res.json({
        entry: interaction.output_text?.trim() || '',
      });
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      console.warn(`/api/dive-log (${status}): ${message}`);
      res.status(status).json({ error: message });
    }
  });

  // Vite dev middleware vs production static serve
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`THE DESCENT server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
