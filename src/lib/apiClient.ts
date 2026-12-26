import type {
  AnswerKey,
  Assignment,
  Lesson,
  PptContent,
  PracticalActivity,
  QualityReport,
  SyllabusAnalysisResult,
  VideoContent,
  WeeklyWorksheet,
} from '../types/curriculum.ts';

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status}).`);
  }
  return data as T;
}

async function downloadBinary(url: string, body: unknown, fallbackName: string): Promise<void> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error || `Download failed (${res.status}).`);
  }
  const blob = await res.blob();
  const disposition = res.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="?([^"]+)"?/i);
  const fileName = match ? match[1] : fallbackName;

  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(objectUrl);
}

export async function apiAnalyzeSyllabus(
  params: {
    fileName: string;
    base64Data: string;
    className: string;
    subjectName: string;
    academicYear: string;
    teachingHoursPerWeek: number;
    targetDays?: number;
    classDays?: string[];
    startTime?: string;
    endTime?: string;
    startDate?: string;
  },
  onStatus?: (message: string) => void
): Promise<{
  fileType: string;
  extractedContent: string;
  analysis: SyllabusAnalysisResult;
}> {
  const res = await fetch('/api/ai/analyze-syllabus', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });

  const contentType = res.headers.get('Content-Type') || '';
  if (!res.ok || !contentType.includes('application/x-ndjson')) {
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || `Request failed (${res.status}).`);
    }
    return data as {
      fileType: string;
      extractedContent: string;
      analysis: SyllabusAnalysisResult;
    };
  }

  const reader = res.body?.getReader();
  if (!reader) {
    throw new Error('Streaming response unavailable in this browser.');
  }

  const decoder = new TextDecoder();
  let buffer = '';
  let finalData: {
    fileType: string;
    extractedContent: string;
    analysis: SyllabusAnalysisResult;
  } | null = null;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      let event: {
        type?: string;
        message?: string;
        error?: string;
        data?: {
          fileType: string;
          extractedContent: string;
          analysis: SyllabusAnalysisResult;
        };
      };
      try {
        event = JSON.parse(trimmed);
      } catch {
        continue;
      }
      if (event.type === 'heartbeat') continue;
      if (event.type === 'status' && event.message) {
        onStatus?.(event.message);
      } else if (event.type === 'error') {
        throw new Error(event.error || 'Syllabus analysis failed.');
      } else if (event.type === 'done' && event.data) {
        finalData = event.data;
      }
    }
  }

  if (buffer.trim()) {
    try {
      const event = JSON.parse(buffer.trim());
      if (event.type === 'error') {
        throw new Error(event.error || 'Syllabus analysis failed.');
      }
      if (event.type === 'done' && event.data) {
        finalData = event.data;
      }
    } catch (err) {
      if (err instanceof Error && !err.message.includes('JSON')) {
        throw err;
      }
    }
  }

  if (!finalData) {
    throw new Error('Syllabus analysis ended unexpectedly. Please try again.');
  }
  return finalData;
}

export async function apiGenerateLesson(params: {
  className: string;
  subjectName: string;
  syllabusContext: string;
  chapterName: string;
  dayNumber: number;
  topicName: string;
  subtopic: string;
  learningObjective?: string;
}) {
  return postJson<{ lesson: Partial<Lesson> }>('/api/ai/generate-lesson', params);
}

export async function apiTransformLesson(params: {
  action: 'simplify' | 'detail' | 'change_examples' | 'more_examples' | 'regenerate_section';
  className: string;
  lesson: Partial<Lesson>;
  selectedSection?: string;
  instruction?: string;
}) {
  return postJson<{ updates: Partial<Lesson> }>('/api/ai/transform-lesson', params);
}

export async function apiGeneratePpt(params: {
  className: string;
  subjectName: string;
  chapterName?: string;
  chapterTopics?: string[];
  mode?: 'day' | 'chapter';
  lesson: Partial<Lesson>;
}) {
  return postJson<{ slides: PptContent['slides'] }>('/api/ai/generate-ppt', params);
}

export async function apiGenerateVideo(params: {
  className: string;
  subjectName: string;
  lesson: Partial<Lesson>;
}) {
  return postJson<{
    video: { durationMinutes: number; voiceoverTone: string; scenes: VideoContent['scenes'] };
  }>('/api/ai/generate-video', params);
}

export async function apiGenerateAssignment(params: {
  className: string;
  subjectName: string;
  lesson: Partial<Lesson>;
}) {
  return postJson<{
    result: {
      difficulty: string;
      remember: Assignment['remember'];
      understand: Assignment['understand'];
      apply: Assignment['apply'];
      think: Assignment['think'];
      creativeActivity: Assignment['creativeActivity'];
      answers: AnswerKey['answers'];
      gradingNotes: string;
    };
  }>('/api/ai/generate-assignment', params);
}

export async function apiRunQualityCheck(params: {
  className: string;
  lesson: Partial<Lesson>;
  ppt?: PptContent | null;
  assignment?: Assignment | null;
}) {
  return postJson<{ report: QualityReport }>('/api/ai/quality-check', params);
}

export async function downloadTheoryPdf(lesson: Lesson, className: string, subjectName: string) {
  return downloadBinary(
    '/api/export/theory-pdf',
    { lesson, className, subjectName },
    `Day_${lesson.dayNumber}_Theory.pdf`
  );
}

export async function downloadQuizPdf(
  lesson: Lesson,
  className: string,
  subjectName: string,
  includeAnswers = false
) {
  return downloadBinary(
    '/api/export/quiz-pdf',
    { lesson, className, subjectName, includeAnswers },
    `Day_${lesson.dayNumber}_${includeAnswers ? 'Quiz_Questions_and_Answers' : 'Quiz_Questions'}.pdf`
  );
}

export async function downloadAssignmentPdf(
  lesson: Lesson,
  assignment: Assignment,
  className: string,
  subjectName: string,
  answerKey?: AnswerKey | null,
  includeQuestionsWithAnswers = false
) {
  const filename = answerKey
    ? includeQuestionsWithAnswers
      ? `Day_${lesson.dayNumber}_Assignment_Questions_and_Answers.pdf`
      : `Day_${lesson.dayNumber}_Answer_Key.pdf`
    : `Day_${lesson.dayNumber}_Assignment_Questions.pdf`;
  return downloadBinary(
    '/api/export/assignment-pdf',
    {
      lesson,
      assignment,
      answerKey: answerKey ?? null,
      includeQuestionsWithAnswers,
      className,
      subjectName,
    },
    filename
  );
}

export async function apiGeneratePractical(params: {
  className: string;
  subjectName: string;
  lesson: Partial<Lesson>;
}) {
  return postJson<{ practicalActivity: PracticalActivity }>('/api/ai/generate-practical', params);
}

export async function apiGenerateWeeklyAssignment(params: {
  className: string;
  subjectName: string;
  weekLabel: string;
  lessons: Array<Partial<Lesson>>;
}) {
  return postJson<{ worksheet: WeeklyWorksheet }>('/api/ai/generate-weekly-assignment', params);
}

export async function downloadWeeklyWorksheetPdf(
  worksheet: WeeklyWorksheet,
  className: string,
  subjectName: string
) {
  return downloadBinary(
    '/api/export/weekly-assignment-pdf',
    { worksheet, className, subjectName },
    `${worksheet.weekLabel.replace(/[^a-zA-Z0-9]+/g, '_')}_Worksheet.pdf`
  );
}

export async function downloadPptxDeck(
  lesson: Lesson,
  ppt: PptContent,
  className: string,
  subjectName: string
) {
  return downloadBinary(
    '/api/export/pptx',
    { lesson, ppt, className, subjectName },
    `Day_${lesson.dayNumber}_Slides.pptx`
  );
}

export async function downloadLessonZip(params: {
  lesson: Lesson;
  className: string;
  subjectName: string;
  ppt?: PptContent | null;
  assignment?: Assignment | null;
  answerKey?: AnswerKey | null;
  video?: VideoContent | null;
  includeQuizAnswers?: boolean;
}) {
  return downloadBinary(
    '/api/export/lesson-zip',
    params,
    `Day_${params.lesson.dayNumber}_Complete_Lesson.zip`
  );
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma !== -1 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}
