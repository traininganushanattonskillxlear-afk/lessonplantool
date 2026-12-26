import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import {
  buildAssignmentPdfBuffer,
  buildLessonZipBuffer,
  buildPptxBuffer,
  buildQuizPdfBuffer,
  buildTheoryPdfBuffer,
  buildWeeklyWorksheetPdfBuffer,
} from './server/exporters.ts';
import { extractSyllabusFromUpload } from './server/extractors.ts';
import {
  analyzeSyllabusWithAI,
  generateAssignmentWithAI,
  generateFullLessonWithAI,
  generatePptWithAI,
  generatePracticalFromTheoryWithAI,
  generateVideoScriptWithAI,
  generateWeeklyAssignmentWithAI,
  runQualityCheckWithAI,
  transformLessonWithAI,
} from './server/gemini.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(express.json({ limit: '24mb' }));

// Basic security headers (preserving iframe embedding)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Simple sliding-window in-memory rate limiter for AI endpoints
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function aiRateLimit(req: Request, res: Response, next: NextFunction) {
  const key = req.ip || 'unknown';
  const now = Date.now();
  const windowMs = 60 * 1000;
  const maxRequests = 25;
  const existing = rateBuckets.get(key);
  if (!existing || now > existing.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    next();
    return;
  }
  if (existing.count >= maxRequests) {
    res.status(429).json({ error: 'Too many AI requests. Please wait a moment and try again.' });
    return;
  }
  existing.count += 1;
  next();
}

function handleApiError(res: Response, err: unknown, fallbackMessage: string) {
  const message = err instanceof Error ? err.message : fallbackMessage;
  if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED')) {
    res.status(401).json({
      error: 'Gemini API key is missing or invalid. Please check your key in Settings > Secrets.',
    });
    return;
  }
  if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
    res.status(429).json({
      error: 'AI quota limit reached. Please retry in a few moments.',
    });
    return;
  }
  console.error('[API Error]', fallbackMessage, err);
  res.status(500).json({ error: message || fallbackMessage });
}

function safeDownloadName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'lesson';
}

// ------------------------------------------------------------------
// AI Routes
// ------------------------------------------------------------------
const WEEKDAY_INDEX: Record<string, number> = {
  Sunday: 0,
  Monday: 1,
  Tuesday: 2,
  Wednesday: 3,
  Thursday: 4,
  Friday: 5,
  Saturday: 6,
};

function formatTime12h(hhmm: string): string {
  const match = hhmm.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return hhmm;
  let h = Number(match[1]);
  const m = match[2];
  const suffix = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return m === '00' ? `${h} ${suffix}` : `${h}:${m} ${suffix}`;
}

function calcSessionHours(startTime: string, endTime: string): number {
  const s = startTime.match(/^(\d{1,2}):(\d{2})$/);
  const e = endTime.match(/^(\d{1,2}):(\d{2})$/);
  if (!s || !e) return 2;
  const mins = Number(e[1]) * 60 + Number(e[2]) - (Number(s[1]) * 60 + Number(s[2]));
  return mins > 0 ? Math.round((mins / 60) * 10) / 10 : 2;
}

function computeScheduleDates(
  count: number,
  classDays: string[],
  startDateStr: string | undefined,
  startTime: string,
  endTime: string
): Array<{ scheduledDate: string; sessionDay: string; sessionTime: string; durationHours: number }> {
  const validIndices = classDays
    .map((d) => WEEKDAY_INDEX[d])
    .filter((i): i is number => typeof i === 'number');
  const daySet = new Set(validIndices.length ? validIndices : [6, 0]);
  const timeLabel = `${formatTime12h(startTime)}–${formatTime12h(endTime)}`;
  const durationHours = calcSessionHours(startTime, endTime);

  const cursor = startDateStr ? new Date(`${startDateStr}T12:00:00Z`) : new Date();
  if (Number.isNaN(cursor.getTime())) {
    cursor.setTime(Date.now());
  }

  const out: Array<{ scheduledDate: string; sessionDay: string; sessionTime: string; durationHours: number }> = [];
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const fullDayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  let safety = 0;
  while (out.length < count && safety < 1500) {
    const dow = cursor.getUTCDay();
    if (daySet.has(dow)) {
      const dd = String(cursor.getUTCDate()).padStart(2, '0');
      const mon = monthNames[cursor.getUTCMonth()];
      const yyyy = cursor.getUTCFullYear();
      out.push({
        scheduledDate: `${dayNames[dow]}, ${dd} ${mon} ${yyyy} · ${timeLabel}`,
        sessionDay: fullDayNames[dow],
        sessionTime: timeLabel,
        durationHours,
      });
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    safety += 1;
  }
  return out;
}

const analyzeSchema = z.object({
  fileName: z.string().min(1).max(200),
  base64Data: z.string().min(1),
  className: z.string().min(1).max(60),
  subjectName: z.string().min(1).max(100),
  academicYear: z.string().min(1).max(32),
  teachingHoursPerWeek: z.number().int().min(1).max(40).default(4),
  targetDays: z.number().int().min(1).max(250).optional(),
  classDays: z.array(z.string()).min(1).max(7).default(['Saturday', 'Sunday']),
  startTime: z.string().max(16).default('16:00'),
  endTime: z.string().max(16).default('18:00'),
  startDate: z.string().max(20).optional(),
});

app.post('/api/ai/analyze-syllabus', aiRateLimit, async (req, res) => {
  const parsed = analyzeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid syllabus upload payload.', details: parsed.error.flatten() });
    return;
  }

  let closed = false;
  res.on('close', () => {
    if (!res.writableEnded) {
      closed = true;
    }
  });

  res.status(200);
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  const sendEvent = (payload: Record<string, unknown>) => {
    if (!closed && !res.writableEnded) {
      res.write(`${JSON.stringify(payload)}\n`);
    }
  };

  const heartbeat = setInterval(() => {
    sendEvent({ type: 'heartbeat' });
  }, 8000);

  try {
    sendEvent({ type: 'status', message: 'Reading uploaded syllabus...' });
    const extracted = await extractSyllabusFromUpload(parsed.data.fileName, parsed.data.base64Data);
    const sessionHours = calcSessionHours(parsed.data.startTime, parsed.data.endTime);
    const computedWeeklyHours = Math.max(1, Math.round(parsed.data.classDays.length * sessionHours));

    sendEvent({ type: 'status', message: 'Analyzing chapters & planning day-wise sessions...' });
    let lastProgressAt = 0;
    const analysis = await analyzeSyllabusWithAI({
      fileName: parsed.data.fileName,
      fileType: extracted.fileType,
      textContent: extracted.textContent,
      base64Pdf: extracted.base64Pdf,
      className: parsed.data.className,
      subjectName: parsed.data.subjectName,
      academicYear: parsed.data.academicYear,
      teachingHoursPerWeek: computedWeeklyHours,
      targetDays: parsed.data.targetDays,
      classDays: parsed.data.classDays,
      startTime: formatTime12h(parsed.data.startTime),
      endTime: formatTime12h(parsed.data.endTime),
      sessionHours,
      onProgress: (chars) => {
        const now = Date.now();
        if (now - lastProgressAt > 1500) {
          lastProgressAt = now;
          sendEvent({
            type: 'status',
            message: `Building day-wise plan (${Math.max(1, Math.round(chars / 100))} sections)...`,
          });
        }
      },
    });

    const plan = Array.isArray((analysis as { dayWisePlan?: unknown[] }).dayWisePlan)
      ? ((analysis as { dayWisePlan: Array<Record<string, unknown>> }).dayWisePlan)
      : [];
    const scheduleSlots = computeScheduleDates(
      plan.length,
      parsed.data.classDays,
      parsed.data.startDate,
      parsed.data.startTime,
      parsed.data.endTime
    );
    const enrichedPlan = plan.map((item, idx) => ({
      ...item,
      ...(scheduleSlots[idx] || {}),
    }));

    sendEvent({
      type: 'done',
      data: {
        fileType: extracted.fileType,
        extractedContent: extracted.textContent.slice(0, 55000),
        analysis: {
          ...analysis,
          dayWisePlan: enrichedPlan,
        },
      },
    });
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : 'Failed to analyze the uploaded syllabus.';
    let friendly = rawMsg || 'Failed to analyze the uploaded syllabus.';
    if (rawMsg.includes('API_KEY_INVALID') || rawMsg.includes('PERMISSION_DENIED')) {
      friendly = 'Gemini API key is missing or invalid. Please check your key in Settings > Secrets.';
    } else if (rawMsg.includes('RESOURCE_EXHAUSTED') || rawMsg.includes('429')) {
      friendly = 'AI quota limit reached. Please retry in a few moments.';
    } else {
      console.error('[API Error] Failed to analyze the uploaded syllabus.', err);
    }
    sendEvent({ type: 'error', error: friendly });
  } finally {
    clearInterval(heartbeat);
    if (!res.writableEnded) {
      res.end();
    }
  }
});

const generateLessonSchema = z.object({
  className: z.string().min(1).max(60),
  subjectName: z.string().min(1).max(100),
  syllabusContext: z.string().max(10000).default(''),
  chapterName: z.string().min(1).max(180),
  dayNumber: z.number().int().min(1).max(365),
  topicName: z.string().min(1).max(200),
  subtopic: z.string().max(240).default(''),
  learningObjective: z.string().max(600).optional(),
});

app.post('/api/ai/generate-lesson', aiRateLimit, async (req, res) => {
  const parsed = generateLessonSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid lesson generation request.' });
    return;
  }
  try {
    const lesson = await generateFullLessonWithAI(parsed.data);
    res.json({ lesson });
  } catch (err) {
    handleApiError(res, err, 'Failed to generate daily lesson.');
  }
});

const transformSchema = z.object({
  action: z.enum(['simplify', 'detail', 'change_examples', 'more_examples', 'regenerate_section']),
  className: z.string().min(1).max(60),
  lesson: z.record(z.string(), z.unknown()),
  selectedSection: z.string().max(60).optional(),
  instruction: z.string().max(500).optional(),
});

app.post('/api/ai/transform-lesson', aiRateLimit, async (req, res) => {
  const parsed = transformSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid lesson transform request.' });
    return;
  }
  try {
    const updates = await transformLessonWithAI(parsed.data);
    res.json({ updates });
  } catch (err) {
    handleApiError(res, err, 'Failed to refine lesson content.');
  }
});

const assetSchema = z.object({
  className: z.string().min(1).max(60),
  subjectName: z.string().min(1).max(100),
  lesson: z.record(z.string(), z.unknown()),
});

const pptSchema = assetSchema.extend({
  chapterName: z.string().max(180).optional(),
  chapterTopics: z.array(z.string().max(240)).max(40).optional(),
  mode: z.enum(['day', 'chapter']).optional(),
});

app.post('/api/ai/generate-ppt', aiRateLimit, async (req, res) => {
  const parsed = pptSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid PPT generation request.' });
    return;
  }
  try {
    const ppt = await generatePptWithAI(parsed.data);
    res.json(ppt);
  } catch (err) {
    handleApiError(res, err, 'Failed to generate PPT content.');
  }
});

app.post('/api/ai/generate-video', aiRateLimit, async (req, res) => {
  const parsed = assetSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid video script generation request.' });
    return;
  }
  try {
    const video = await generateVideoScriptWithAI(parsed.data);
    res.json({ video });
  } catch (err) {
    handleApiError(res, err, 'Failed to generate video script.');
  }
});

app.post('/api/ai/generate-assignment', aiRateLimit, async (req, res) => {
  const parsed = assetSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid assignment generation request.' });
    return;
  }
  try {
    const result = await generateAssignmentWithAI(parsed.data);
    res.json({ result });
  } catch (err) {
    handleApiError(res, err, 'Failed to generate daily assignment.');
  }
});

app.post('/api/ai/generate-practical', aiRateLimit, async (req, res) => {
  const parsed = assetSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid practical generation request.' });
    return;
  }
  try {
    const practicalActivity = await generatePracticalFromTheoryWithAI(parsed.data);
    res.json({ practicalActivity });
  } catch (err) {
    handleApiError(res, err, 'Failed to generate practical lab from theory.');
  }
});

const weeklyAssignmentSchema = z.object({
  className: z.string().min(1).max(60),
  subjectName: z.string().min(1).max(100),
  weekLabel: z.string().min(1).max(80).default('Sunday Whole-Week Assignment'),
  lessons: z.array(z.record(z.string(), z.unknown())).min(1).max(14),
});

app.post('/api/ai/generate-weekly-assignment', aiRateLimit, async (req, res) => {
  const parsed = weeklyAssignmentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid weekly assignment request.' });
    return;
  }
  try {
    const worksheet = await generateWeeklyAssignmentWithAI(parsed.data);
    res.json({ worksheet });
  } catch (err) {
    handleApiError(res, err, 'Failed to generate Sunday weekly assignment.');
  }
});

const qualitySchema = z.object({
  className: z.string().min(1).max(60),
  lesson: z.record(z.string(), z.unknown()),
  ppt: z.record(z.string(), z.unknown()).nullable().optional(),
  assignment: z.record(z.string(), z.unknown()).nullable().optional(),
});

app.post('/api/ai/quality-check', aiRateLimit, async (req, res) => {
  const parsed = qualitySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid quality check request.' });
    return;
  }
  try {
    const report = await runQualityCheckWithAI(parsed.data);
    res.json({ report });
  } catch (err) {
    handleApiError(res, err, 'Failed to run quality check.');
  }
});

// ------------------------------------------------------------------
// Download & Export Routes (PDF, PPTX, ZIP)
// ------------------------------------------------------------------
app.post('/api/export/theory-pdf', async (req, res) => {
  try {
    const { lesson, className = 'Class 4', subjectName = 'Artificial Intelligence' } = req.body || {};
    if (!lesson || !lesson.title) {
      res.status(400).json({ error: 'Lesson data is required.' });
      return;
    }
    const buf = buildTheoryPdfBuffer(lesson, String(className), String(subjectName));
    const file = safeDownloadName(`Day_${lesson.dayNumber}_${lesson.title}_Theory.pdf`);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${file}"`);
    res.send(buf);
  } catch (err) {
    handleApiError(res, err, 'Failed to export theory PDF.');
  }
});

app.post('/api/export/quiz-pdf', async (req, res) => {
  try {
    const {
      lesson,
      includeAnswers = false,
      className = 'Class 4',
      subjectName = 'Artificial Intelligence',
    } = req.body || {};
    if (!lesson || !lesson.title) {
      res.status(400).json({ error: 'Lesson data is required.' });
      return;
    }
    const withAnswers = Boolean(includeAnswers);
    const buf = buildQuizPdfBuffer(lesson, String(className), String(subjectName), withAnswers);
    const suffix = withAnswers ? 'Quiz_Questions_and_Answers.pdf' : 'Quiz_Questions.pdf';
    const file = safeDownloadName(`Day_${lesson.dayNumber}_${lesson.title}_${suffix}`);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${file}"`);
    res.send(buf);
  } catch (err) {
    handleApiError(res, err, 'Failed to export quiz PDF.');
  }
});

app.post('/api/export/assignment-pdf', async (req, res) => {
  try {
    const {
      lesson,
      assignment,
      answerKey = null,
      includeQuestionsWithAnswers = false,
      className = 'Class 4',
      subjectName = 'Artificial Intelligence',
    } = req.body || {};
    if (!lesson || !assignment) {
      res.status(400).json({ error: 'Lesson and assignment data are required.' });
      return;
    }
    const withQA = Boolean(includeQuestionsWithAnswers && answerKey);
    const buf = buildAssignmentPdfBuffer(
      lesson,
      assignment,
      String(className),
      String(subjectName),
      answerKey,
      withQA
    );
    const suffix = answerKey
      ? withQA
        ? 'Assignment_Questions_and_Answers.pdf'
        : 'Answer_Key.pdf'
      : 'Assignment_Questions.pdf';
    const file = safeDownloadName(`Day_${lesson.dayNumber}_${lesson.title}_${suffix}`);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${file}"`);
    res.send(buf);
  } catch (err) {
    handleApiError(res, err, 'Failed to export assignment PDF.');
  }
});

app.post('/api/export/weekly-assignment-pdf', async (req, res) => {
  try {
    const {
      worksheet,
      className = 'Class 4',
      subjectName = 'Artificial Intelligence',
    } = req.body || {};
    if (!worksheet || !worksheet.title) {
      res.status(400).json({ error: 'Weekly worksheet data is required.' });
      return;
    }
    const buf = buildWeeklyWorksheetPdfBuffer(worksheet, String(className), String(subjectName));
    const file = safeDownloadName(`${worksheet.weekLabel || 'Sunday_Weekly'}_Worksheet.pdf`);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${file}"`);
    res.send(buf);
  } catch (err) {
    handleApiError(res, err, 'Failed to export weekly worksheet PDF.');
  }
});

app.post('/api/export/pptx', async (req, res) => {
  try {
    const { lesson, ppt, className = 'Class 4', subjectName = 'Artificial Intelligence' } = req.body || {};
    if (!lesson || !ppt?.slides?.length) {
      res.status(400).json({ error: 'PPT slides are required.' });
      return;
    }
    const buf = await buildPptxBuffer(lesson, ppt, String(className), String(subjectName));
    const file = safeDownloadName(`Day_${lesson.dayNumber}_${lesson.title}_Slides.pptx`);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
    res.setHeader('Content-Disposition', `attachment; filename="${file}"`);
    res.send(buf);
  } catch (err) {
    handleApiError(res, err, 'Failed to export PPTX deck.');
  }
});

app.post('/api/export/lesson-zip', async (req, res) => {
  try {
    const {
      lesson,
      className = 'Class 4',
      subjectName = 'Artificial Intelligence',
      ppt = null,
      assignment = null,
      answerKey = null,
      video = null,
      includeQuizAnswers = false,
    } = req.body || {};
    if (!lesson || !lesson.title) {
      res.status(400).json({ error: 'Lesson data is required.' });
      return;
    }
    const buf = await buildLessonZipBuffer({
      lesson,
      className: String(className),
      subjectName: String(subjectName),
      ppt,
      assignment,
      answerKey,
      video,
      includeQuizAnswers: Boolean(includeQuizAnswers),
    });
    const file = safeDownloadName(`Day_${lesson.dayNumber}_${lesson.title}_Bundle.zip`);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${file}"`);
    res.send(buf);
  } catch (err) {
    handleApiError(res, err, 'Failed to build lesson ZIP bundle.');
  }
});

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

async function startServer() {
  const port = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  if (isProd) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`NATTON SkillX Junior server running on port ${port}`);
  });
}

void startServer();
