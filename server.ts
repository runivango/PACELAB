import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import multer from 'multer';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// Allowed document types & canonical standard MIME types
const ALLOWED_DOC_TYPES: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

const ALLOWED_MIME_SET = new Set(Object.values(ALLOWED_DOC_TYPES));

function resolveCanonicalMimeType(fileName: string, reportedMime: string): string | null {
  const ext = path.extname(fileName).toLowerCase();
  if (ext && ALLOWED_DOC_TYPES[ext]) {
    return ALLOWED_DOC_TYPES[ext];
  }
  if (ALLOWED_MIME_SET.has(reportedMime)) {
    return reportedMime;
  }
  return null;
}

// Bounded in-memory document store for grounded Q&A follow-ups (30 min TTL, max 15 docs)
interface StoredDocument {
  id: string;
  fileName: string;
  mimeType: string;
  buffer: Buffer;
  fileUri?: string;
  createdAt: number;
}

const documentStore = new Map<string, StoredDocument>();
const DOC_TTL_MS = 30 * 60 * 1000;
const MAX_STORED_DOCS = 15;
const INLINE_SIZE_LIMIT_BYTES = 8 * 1024 * 1024; // >8MB uses Files API

function pruneDocumentStore(): void {
  const now = Date.now();
  for (const [id, doc] of documentStore.entries()) {
    if (now - doc.createdAt > DOC_TTL_MS) {
      documentStore.delete(id);
    }
  }
  while (documentStore.size > MAX_STORED_DOCS) {
    const oldestKey = documentStore.keys().next().value;
    if (!oldestKey) break;
    documentStore.delete(oldestKey);
  }
}

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('MISSING_API_KEY');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function buildDocumentInputBlock(
  ai: GoogleGenAI,
  doc: StoredDocument
): Promise<{ type: 'document'; mime_type: string; data?: string; uri?: string }> {
  if (doc.buffer.length <= INLINE_SIZE_LIMIT_BYTES) {
    return {
      type: 'document',
      mime_type: doc.mimeType,
      data: doc.buffer.toString('base64'),
    };
  }

  if (!doc.fileUri) {
    const blob = new Blob([new Uint8Array(doc.buffer)], { type: doc.mimeType });
    const uploaded = await ai.files.upload({
      file: blob,
      config: { mimeType: doc.mimeType, displayName: doc.fileName },
    });
    if (!uploaded.uri) {
      throw new Error('No se pudo obtener URI del archivo grande en la Files API.');
    }
    doc.fileUri = uploaded.uri;
  }

  return {
    type: 'document',
    mime_type: doc.mimeType,
    uri: doc.fileUri,
  };
}

function mapGeminiError(err: unknown): { status: number; message: string } {
  if (err instanceof Error && err.message === 'MISSING_API_KEY') {
    return {
      status: 503,
      message:
        'La clave GEMINI_API_KEY no está configurada en el servidor. Configúrala en Settings > Secrets para habilitar el análisis de documentos.',
    };
  }
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('403') || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message:
        'Error de autenticación con Gemini API. Verifica tu API key en el panel Settings > Secrets.',
    };
  }
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'Cuota temporal agotada en Gemini API. Intenta nuevamente en unos segundos.',
    };
  }
  return {
    status: 500,
    message: `No se pudo completar el análisis del documento: ${msg}`,
  };
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 20 * 1024 * 1024, // 20 MB max
    files: 1,
  },
});

const ANALYSIS_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    documentType: {
      type: 'string',
      description: 'Categoría del documento (ej. Analítica Sanguínea, Plan de Entrenamiento, Informe Fisiológico, Estrategia Nutricional).',
    },
    summary: {
      type: 'string',
      description: 'Resumen ejecutivo conciso en español (3 a 5 líneas) enfocado en maratón de alto rendimiento.',
    },
    keyPoints: {
      type: 'array',
      items: { type: 'string' },
      description: 'Lista de 3 a 7 hallazgos o puntos clave respaldados por el archivo.',
    },
    structuredMetrics: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string' },
          value: { type: 'string' },
          context: { type: 'string' },
        },
        required: ['label', 'value'],
      },
      description: 'Métricas cuantitativas relevantes extraídas del archivo.',
    },
    extractedBiomarkers: {
      type: 'object',
      description: 'Si el documento es una analítica o contiene valores sanguíneos, extraer los valores numéricos exactos; de lo contrario omitir campos ausentes.',
      properties: {
        date: { type: 'string', description: 'Fecha YYYY-MM-DD si aparece en el documento.' },
        ck: { type: 'number', description: 'Creatinquinasa en U/L' },
        urea: { type: 'number', description: 'Urea en mg/dL' },
        hb: { type: 'number', description: 'Hemoglobina en g/dL' },
        hto: { type: 'number', description: 'Hematocrito en %' },
        iron: { type: 'number', description: 'Hierro sérico en ug/dL' },
        ferritin: { type: 'number', description: 'Ferritina en ng/mL' },
        cortisol: { type: 'number', description: 'Cortisol en ug/dL' },
        testosterone: { type: 'number', description: 'Testosterona en ng/dL' },
        vitaminD: { type: 'number', description: 'Vitamina D en ng/mL' },
        pcr: { type: 'number', description: 'PCR en mg/L' },
        labNotes: { type: 'string', description: 'Observación breve del laboratorio o hallazgo clínico.' },
      },
    },
    recommendations: {
      type: 'array',
      items: { type: 'string' },
      description: '2 a 4 recomendaciones prácticas para un maratonista sub-2:10 entrenando en Bogotá (2,600 m).',
    },
  },
  required: ['documentType', 'summary', 'keyPoints', 'structuredMetrics', 'recommendations'],
};

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // POST /api/documents/analyze — Accepts PDF, DOCX, XLSX, PPTX via multipart/form-data
  app.post('/api/documents/analyze', upload.single('file'), async (req, res) => {
    try {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Adjunta un archivo PDF, Word (.docx), Excel (.xlsx) o PowerPoint (.pptx).' });
        return;
      }

      const canonicalMime = resolveCanonicalMimeType(file.originalname, file.mimetype);
      if (!canonicalMime) {
        res.status(400).json({
          error: 'Formato no soportado. Solo se permiten archivos .pdf, .docx, .xlsx y .pptx.',
        });
        return;
      }

      const customPrompt =
        typeof req.body?.prompt === 'string' && req.body.prompt.trim().length > 0
          ? req.body.prompt.trim().slice(0, 1200)
          : 'Analiza este documento técnico o clínico para un maratonista élite preparando sub-2:10 en Bogotá (2,600 m). Resume hallazgos clave, extrae métricas estructuradas y biomarcadores sanguíneos si están presentes.';

      pruneDocumentStore();
      const docId = crypto.randomUUID();
      const storedDoc: StoredDocument = {
        id: docId,
        fileName: path.basename(file.originalname),
        mimeType: canonicalMime,
        buffer: file.buffer,
        createdAt: Date.now(),
      };
      documentStore.set(docId, storedDoc);

      const ai = createGeminiClient();
      const docBlock = await buildDocumentInputBlock(ai, storedDoc);

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction:
          'Eres un científico del deporte y médico deportivo especializado en maratón de alto rendimiento en altitud (Bogotá, 2,600 m s.n.m., meta sub-2:10:00). Responde siempre en español claro y técnico, basándote estrictamente en el contenido del documento adjunto sin inventar cifras no presentes.',
        input: [
          docBlock,
          {
            type: 'text',
            text: customPrompt,
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: ANALYSIS_RESPONSE_SCHEMA,
        },
      });

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        res.status(502).json({ error: 'El modelo no devolvió contenido estructurado para el documento.' });
        return;
      }

      const parsed = JSON.parse(rawJson);
      res.json({
        documentId: docId,
        analysis: {
          fileName: storedDoc.fileName,
          mimeType: storedDoc.mimeType,
          ...parsed,
        },
      });
    } catch (err) {
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // POST /api/documents/ask — Grounded Q&A over a previously uploaded document
  app.post('/api/documents/ask', async (req, res) => {
    try {
      const { documentId, question, history } = req.body as {
        documentId?: string;
        question?: string;
        history?: Array<{ role: 'user' | 'assistant'; text: string }>;
      };

      if (!documentId || typeof documentId !== 'string') {
        res.status(400).json({ error: 'Se requiere un documentId válido.' });
        return;
      }
      if (!question || typeof question !== 'string' || !question.trim()) {
        res.status(400).json({ error: 'Escribe una pregunta sobre el documento.' });
        return;
      }

      pruneDocumentStore();
      const storedDoc = documentStore.get(documentId);
      if (!storedDoc) {
        res.status(404).json({
          error: 'La sesión del documento expiró. Vuelve a subir el archivo para hacer nuevas consultas.',
        });
        return;
      }

      const ai = createGeminiClient();
      const docBlock = await buildDocumentInputBlock(ai, storedDoc);

      const safeHistory = Array.isArray(history)
        ? history
            .slice(-6)
            .filter((h) => h && typeof h.text === 'string' && (h.role === 'user' || h.role === 'assistant'))
            .map((h) => `${h.role === 'user' ? 'Atleta' : 'Analista'}: ${h.text.slice(0, 800)}`)
            .join('\n')
        : '';

      const promptText = safeHistory
        ? `Historial previo:\n${safeHistory}\n\nNueva pregunta sobre el archivo "${storedDoc.fileName}":\n${question.trim().slice(0, 1500)}`
        : `Pregunta sobre el archivo "${storedDoc.fileName}":\n${question.trim().slice(0, 1500)}`;

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction:
          'Responde preguntas estrictamente fundamentadas en el documento adjunto. Cita cifras, fechas, hojas o secciones específicas del archivo. Si un dato no aparece en el documento, indícalo con claridad. Idioma: español.',
        input: [
          docBlock,
          {
            type: 'text',
            text: promptText,
          },
        ],
      });

      const answer = interaction.output_text?.trim();
      if (!answer) {
        res.status(502).json({ error: 'No se recibió respuesta del modelo.' });
        return;
      }

      res.json({ answer });
    } catch (err) {
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // Multer error handler
  app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({ error: 'El archivo excede el límite permitido de 20 MB.' });
        return;
      }
      res.status(400).json({ error: `Error al procesar la carga: ${err.message}` });
      return;
    }
    next(err);
  });

  if (!IS_PROD) {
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PACE LAB server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
