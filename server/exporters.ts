import crypto from 'crypto';
import fs from 'fs';
import { jsPDF } from 'jspdf';
import JSZip from 'jszip';
import path from 'path';
import PptxGenJS from 'pptxgenjs';
import { fileURLToPath } from 'url';

const __exporterDir = path.dirname(fileURLToPath(import.meta.url));

let cachedLogoDataUri: string | null | undefined;
function getCompanyLogoDataUri(): string | null {
  if (cachedLogoDataUri !== undefined) return cachedLogoDataUri;
  const candidates = [
    path.resolve(__exporterDir, '../public/assets/aistudio/skillx_junior_aa8762b5.png'),
    path.resolve(process.cwd(), 'public/assets/aistudio/skillx_junior_aa8762b5.png'),
    path.resolve(process.cwd(), 'dist/assets/aistudio/skillx_junior_aa8762b5.png'),
  ];
  for (const filePath of candidates) {
    try {
      if (fs.existsSync(filePath)) {
        const b64 = fs.readFileSync(filePath).toString('base64');
        cachedLogoDataUri = `data:image/png;base64,${b64}`;
        return cachedLogoDataUri;
      }
    } catch {
      // continue checking fallback paths
    }
  }
  cachedLogoDataUri = null;
  return null;
}

type SlideVisualKey =
  | 'story'
  | 'definition'
  | 'concept'
  | 'examples'
  | 'question'
  | 'activity'
  | 'vision'
  | 'speech'
  | 'ml_data'
  | 'robotics'
  | 'genai'
  | 'ethics';

const SLIDE_IMAGE_FILENAMES: Record<SlideVisualKey, string> = {
  vision: 'topic_computer_vision_1798258363431.jpg',
  speech: 'topic_speech_voice_1798258363593.jpg',
  ml_data: 'topic_ml_data_1798258365023.jpg',
  robotics: 'topic_robotics_sensors_1798258366539.jpg',
  genai: 'topic_genai_creative_1798258365333.jpg',
  ethics: 'topic_ai_ethics_safety_1798258364438.jpg',
  story: 'slide_story_illustration_1798113858347.jpg',
  definition: 'slide_definition_concept_1798113860287.jpg',
  concept: 'slide_how_it_works_1798113861830.jpg',
  examples: 'slide_real_examples_1798113861610.jpg',
  question: 'slide_class_question_1798113860701.jpg',
  activity: 'slide_hands_on_activity_1798113859754.jpg',
};

const cachedSlideImages: Partial<Record<SlideVisualKey, string | null>> = {};

function getSlideImageDataUri(key: SlideVisualKey): string | null {
  if (key in cachedSlideImages) {
    return cachedSlideImages[key] ?? null;
  }
  const fileName = SLIDE_IMAGE_FILENAMES[key];
  const candidates = [
    path.resolve(__exporterDir, '../src/assets/images', fileName),
    path.resolve(process.cwd(), 'src/assets/images', fileName),
    path.resolve(process.cwd(), 'dist/assets', fileName),
  ];
  for (const filePath of candidates) {
    try {
      if (fs.existsSync(filePath)) {
        const b64 = fs.readFileSync(filePath).toString('base64');
        const uri = `data:image/jpeg;base64,${b64}`;
        cachedSlideImages[key] = uri;
        return uri;
      }
    } catch {
      // try next path
    }
  }
  cachedSlideImages[key] = null;
  return null;
}

function matchExportTopicVisualKey(haystack: string): SlideVisualKey | null {
  if (/\b(vision|pixel|pixels|camera|photo|picture|image|face unlock|scanner|scan|leaf|object detection|eyes|rgb)\b/.test(haystack)) {
    return 'vision';
  }
  if (/\b(speech|voice|sound|audio|microphone|mic|caption|whisper|accent|smart speaker|alexa|siri|listen|nlp|language)\b/.test(haystack)) {
    return 'speech';
  }
  if (/\b(machine learning|training|train data|dataset|label|pattern|sort|sorting|classify|classification|prediction|algorithm|model|regression|clustering|data)\b/.test(haystack)) {
    return 'ml_data';
  }
  if (/\b(robot|robots|robotics|drone|quadcopter|sensor|sensors|motor|actuator|autonomous|self-driving|automation|hardware)\b/.test(haystack)) {
    return 'robotics';
  }
  if (/\b(generative|genai|prompt|prompts|chatbot|chatgpt|gemini|llm|story generator|art generator|music generator|creative ai|compose|draw|write)\b/.test(haystack)) {
    return 'genai';
  }
  if (/\b(ethic|ethics|ethical|safety|safe|privacy|private|bias|fair|fairness|responsible|deepfake|scam|security|trust|permission|protect)\b/.test(haystack)) {
    return 'ethics';
  }
  return null;
}

function resolveExportSlideVisualKey(slide: {
  slideNumber: number;
  title: string;
  layoutType?: string;
  visualCue?: string;
  bullets?: string[];
  imageKey?: string;
}): SlideVisualKey {
  if (slide.imageKey && slide.imageKey in SLIDE_IMAGE_FILENAMES) {
    return slide.imageKey as SlideVisualKey;
  }
  const layout = String(slide.layoutType || '').toLowerCase();
  const title = String(slide.title || '').toLowerCase();
  const haystack = `${title} ${String(slide.visualCue || '').toLowerCase()} ${(slide.bullets || []).join(' ').toLowerCase()}`;

  if (layout === 'question' || /ask the class|check question|challenge question|bonus challenge/.test(title)) {
    return 'question';
  }
  if (layout === 'answer_key' || /answer key/.test(title)) return 'definition';

  const topicMatch = matchExportTopicVisualKey(title) || matchExportTopicVisualKey(haystack);
  if (topicMatch && layout !== 'story' && layout !== 'activity') {
    return topicMatch;
  }

  if (layout === 'cover' || slide.slideNumber === 1) return topicMatch || 'story';
  if (layout === 'story' || /story|origin|backstory|once upon|history/.test(title)) return 'story';
  if (layout === 'activity' || /activity|hands-on|lab|assignment|build|project|challenge/.test(title)) {
    return 'activity';
  }
  if (layout === 'example' || /example|real-world|real-life|application/.test(title)) return topicMatch || 'examples';
  if (layout === 'definition' || /definition|key term|what is|meaning/.test(title)) return topicMatch || 'definition';
  if (layout === 'concept' || layout === 'recap' || /how it works|step|feature|myth|fact|recap|takeaway/.test(title)) {
    return topicMatch || 'concept';
  }

  const cycle: SlideVisualKey[] = ['story', 'definition', 'concept', 'examples', 'question', 'activity'];
  return topicMatch || cycle[(Math.max(1, slide.slideNumber) - 1) % cycle.length];
}

interface ExportLesson {
  dayNumber: number;
  chapterName?: string;
  title: string;
  topicName?: string;
  subtopic?: string;
  learningObjective?: string;
  hook?: string;
  story?: string;
  thinkingQuestion?: string;
  conceptIntro?: string;
  definition?: string;
  simplerExplanation?: string;
  detailedExplanation?: string;
  keyFeatures?: Array<{ title: string; description: string }>;
  examples?: Array<{ title: string; description: string }>;
  analogy?: string;
  applications?: string[];
  misconceptions?: Array<{ myth: string; truth: string }>;
  keyTerms?: Array<{ term: string; definition: string }>;
  takeaways?: string[];
  recap?: string[];
  thinkAboutIt?: string[];
  quizQuestions?: Array<{
    id?: string;
    question: string;
    options: string[];
    correctIndex: number;
    explanation?: string;
  }>;
}

interface ExportPpt {
  slides: Array<{
    slideNumber: number;
    title: string;
    layoutType?: string;
    bullets: string[];
    visualCue?: string;
    speakerNotes?: string;
    takeaway?: string;
    imageKey?: string;
    imageUrl?: string;
  }>;
}

interface ExportAssignment {
  difficulty?: string;
  remember?: Array<{ id: string; prompt: string; hint?: string }>;
  understand?: Array<{ id: string; prompt: string; hint?: string }>;
  apply?: Array<{ id: string; prompt: string; hint?: string }>;
  think?: Array<{ id: string; prompt: string; hint?: string }>;
  creativeActivity?: { title: string; instructions: string; deliverable: string };
}

interface ExportAnswerKey {
  answers?: Array<{ questionId: string; section: string; answer: string; explanation?: string }>;
  gradingNotes?: string;
}

interface ExportVideo {
  durationMinutes?: number;
  voiceoverTone?: string;
  scenes?: Array<{
    sceneNumber: number;
    stage: string;
    durationSec: number;
    visualDescription: string;
    narration: string;
    onScreenText: string;
  }>;
}

function addWrappedText(doc: jsPDF, text: string, x: number, yRef: { y: number }, maxWidth: number, lineHeight = 6) {
  const safe = String(text || '').trim();
  if (!safe) return;
  const lines = doc.splitTextToSize(safe, maxWidth) as string[];
  for (const line of lines) {
    if (yRef.y > 275) {
      doc.addPage();
      yRef.y = 20;
    }
    doc.text(line, x, yRef.y);
    yRef.y += lineHeight;
  }
}

function addSectionHeader(doc: jsPDF, label: string, yRef: { y: number }) {
  if (yRef.y > 260) {
    doc.addPage();
    yRef.y = 20;
  }
  yRef.y += 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(11, 27, 74);
  doc.text(label, 16, yRef.y);
  yRef.y += 2;
  doc.setDrawColor(2, 132, 199);
  doc.setLineWidth(0.5);
  doc.line(16, yRef.y, 194, yRef.y);
  yRef.y += 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(30, 41, 59);
}

export function buildTheoryPdfBuffer(
  lesson: ExportLesson,
  className: string,
  subjectName: string
): Buffer {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const yRef = { y: 18 };

  // Brand banner with larger company logo
  const logoDataUri = getCompanyLogoDataUri();
  doc.setFillColor(11, 27, 74);
  doc.rect(0, 0, 210, 34, 'F');
  doc.setFillColor(0, 168, 232);
  doc.rect(0, 32.5, 210, 1.5, 'F');
  if (logoDataUri) {
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(149, 5, 45, 22, 2.5, 2.5, 'F');
    doc.addImage(logoDataUri, 'PNG', 151, 6, 41, 20);
  }
  doc.setTextColor(125, 211, 252);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(`NATTON SKILLX JUNIOR  |  ${className}  ·  ${subjectName}  ·  DAY ${lesson.dayNumber}`, 16, 12);
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15.5);
  doc.text(lesson.title.slice(0, 48), 16, 23);
  yRef.y = 43;

  doc.setTextColor(71, 85, 105);
  doc.setFontSize(10);
  if (lesson.chapterName) {
    addWrappedText(doc, `Chapter: ${lesson.chapterName}`, 16, yRef, 178, 5.5);
  }
  if (lesson.learningObjective) {
    addWrappedText(doc, `Learning Objective: ${lesson.learningObjective}`, 16, yRef, 178, 5.5);
  }

  if (lesson.hook) {
    addSectionHeader(doc, '1. Real-World Hook', yRef);
    addWrappedText(doc, lesson.hook, 16, yRef, 178);
  }
  if (lesson.story) {
    addSectionHeader(doc, '2. Story & Situation', yRef);
    addWrappedText(doc, lesson.story, 16, yRef, 178);
  }
  if (lesson.thinkingQuestion) {
    addSectionHeader(doc, '3. Thinking Question', yRef);
    addWrappedText(doc, lesson.thinkingQuestion, 16, yRef, 178);
  }
  if (lesson.conceptIntro) {
    addSectionHeader(doc, '4. Connect to the Concept', yRef);
    addWrappedText(doc, lesson.conceptIntro, 16, yRef, 178);
  }
  if (lesson.definition) {
    addSectionHeader(doc, '5. Simple Definition', yRef);
    doc.setFont('helvetica', 'bold');
    addWrappedText(doc, lesson.definition, 16, yRef, 178);
    doc.setFont('helvetica', 'normal');
  }
  if (lesson.detailedExplanation) {
    addSectionHeader(doc, '6. Detailed Explanation', yRef);
    addWrappedText(doc, lesson.detailedExplanation, 16, yRef, 178);
  }
  if (lesson.simplerExplanation) {
    addSectionHeader(doc, "Let's Make It Simpler", yRef);
    addWrappedText(doc, lesson.simplerExplanation, 16, yRef, 178);
  }
  if (lesson.keyFeatures?.length) {
    addSectionHeader(doc, '7. Key Features', yRef);
    for (const f of lesson.keyFeatures) {
      addWrappedText(doc, `• ${f.title}: ${f.description}`, 16, yRef, 178);
    }
  }
  if (lesson.examples?.length) {
    addSectionHeader(doc, '8. Real-Life Examples', yRef);
    for (const ex of lesson.examples) {
      addWrappedText(doc, `• ${ex.title}: ${ex.description}`, 16, yRef, 178);
    }
  }
  if (lesson.analogy) {
    addSectionHeader(doc, '9. Everyday Analogy', yRef);
    addWrappedText(doc, lesson.analogy, 16, yRef, 178);
  }
  if (lesson.applications?.length) {
    addSectionHeader(doc, '10. Real-World Applications', yRef);
    for (const app of lesson.applications) {
      addWrappedText(doc, `• ${app}`, 16, yRef, 178);
    }
  }
  if (lesson.misconceptions?.length) {
    addSectionHeader(doc, '11. Common Misconceptions', yRef);
    for (const m of lesson.misconceptions) {
      addWrappedText(doc, `Myth: ${m.myth}`, 16, yRef, 178);
      addWrappedText(doc, `Truth: ${m.truth}`, 16, yRef, 178);
      yRef.y += 2;
    }
  }
  if (lesson.keyTerms?.length) {
    addSectionHeader(doc, '12. Important Terms', yRef);
    for (const t of lesson.keyTerms) {
      addWrappedText(doc, `• ${t.term}: ${t.definition}`, 16, yRef, 178);
    }
  }
  if (lesson.recap?.length) {
    addSectionHeader(doc, '13. What Did We Learn Today? (Recap)', yRef);
    for (const r of lesson.recap) {
      addWrappedText(doc, `• ${r}`, 16, yRef, 178);
    }
  }
  if (lesson.thinkAboutIt?.length) {
    addSectionHeader(doc, '14. Think About It', yRef);
    for (const q of lesson.thinkAboutIt) {
      addWrappedText(doc, `• ${q}`, 16, yRef, 178);
    }
  }

  return Buffer.from(doc.output('arraybuffer'));
}

export function buildQuizPdfBuffer(
  lesson: ExportLesson,
  className: string,
  subjectName: string,
  includeAnswers = false
): Buffer {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const logoDataUri = getCompanyLogoDataUri();
  const yRef = { y: 42 };
  const letters = ['A', 'B', 'C', 'D', 'E', 'F'];

  doc.setFillColor(11, 27, 74);
  doc.rect(0, 0, 210, 34, 'F');
  doc.setFillColor(includeAnswers ? 241 : 251, includeAnswers ? 90 : 176, includeAnswers ? 41 : 59);
  doc.rect(0, 32.5, 210, 1.5, 'F');
  if (logoDataUri) {
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(149, 5, 45, 22, 2.5, 2.5, 'F');
    doc.addImage(logoDataUri, 'PNG', 151, 6, 41, 20);
  }
  doc.setTextColor(125, 211, 252);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(
    `NATTON SKILLX JUNIOR  |  ${includeAnswers ? 'QUIZ: QUESTIONS + ANSWERS' : 'QUIZ: QUESTIONS ONLY'}`,
    16,
    12
  );
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14.5);
  doc.text(`Day ${lesson.dayNumber}: ${(lesson.title || 'Quick Quiz').slice(0, 44)}`, 16, 23);

  doc.setTextColor(71, 85, 105);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  const questions = lesson.quizQuestions || [];
  addWrappedText(
    doc,
    `${className} · ${subjectName} · Total Questions: ${questions.length}`,
    16,
    yRef,
    178
  );

  if (!includeAnswers) {
    yRef.y += 2;
    doc.setDrawColor(203, 213, 225);
    doc.rect(16, yRef.y, 178, 12);
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    doc.text('Student Name: _________________________   Date: ______________   Score: _____ / ' + questions.length, 20, yRef.y + 7.5);
    yRef.y += 18;
  } else {
    yRef.y += 2;
  }

  addSectionHeader(doc, includeAnswers ? 'Quiz Questions & Answer Key' : 'Multiple Choice Questions', yRef);

  if (questions.length === 0) {
    addWrappedText(doc, 'No quiz questions have been generated for this lesson yet.', 16, yRef, 178);
  } else {
    questions.forEach((q, idx) => {
      if (yRef.y > 250) {
        doc.addPage();
        yRef.y = 20;
      }
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(11, 27, 74);
      doc.setFontSize(10.5);
      addWrappedText(doc, `Q${idx + 1}. ${q.question}`, 16, yRef, 178);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);

      (q.options || []).forEach((opt, oIdx) => {
        const isCorrect = includeAnswers && oIdx === q.correctIndex;
        const letter = letters[oIdx] || String(oIdx + 1);
        if (isCorrect) {
          doc.setFont('helvetica', 'bold');
          doc.setTextColor(21, 128, 61);
          addWrappedText(doc, `   [CORRECT] ${letter}) ${opt}`, 16, yRef, 174);
          doc.setFont('helvetica', 'normal');
          doc.setTextColor(30, 41, 59);
        } else {
          doc.setTextColor(51, 65, 85);
          addWrappedText(doc, `   ${includeAnswers ? '  ' : '( ) '} ${letter}) ${opt}`, 16, yRef, 174);
        }
      });

      if (includeAnswers) {
        const ansLetter = letters[q.correctIndex] || String((q.correctIndex ?? 0) + 1);
        const ansText = q.options?.[q.correctIndex] ?? '';
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(21, 128, 61);
        addWrappedText(doc, `   Answer: ${ansLetter}) ${ansText}`, 16, yRef, 174);
        if (q.explanation) {
          doc.setFont('helvetica', 'italic');
          doc.setTextColor(71, 85, 105);
          addWrappedText(doc, `   Explanation: ${q.explanation}`, 16, yRef, 174);
        }
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(30, 41, 59);
      }
      yRef.y += 4;
    });
  }

  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `NATTON SkillX Junior · Day ${lesson.dayNumber} · ${includeAnswers ? 'Quiz (Questions + Answers)' : 'Quiz (Questions Only)'}`,
      16,
      289
    );
    doc.text(`Page ${i} of ${pageCount}`, 194, 289, { align: 'right' });
  }

  return Buffer.from(doc.output('arraybuffer'));
}

export function buildAssignmentPdfBuffer(
  lesson: ExportLesson,
  assignment: ExportAssignment,
  className: string,
  subjectName: string,
  answerKey?: ExportAnswerKey | null,
  includeQuestionsWithAnswers = false
): Buffer {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const yRef = { y: 40 };

  const logoDataUri = getCompanyLogoDataUri();
  doc.setFillColor(11, 27, 74);
  doc.rect(0, 0, 210, 34, 'F');
  doc.setFillColor(answerKey ? 241 : 0, answerKey ? 90 : 168, answerKey ? 41 : 232);
  doc.rect(0, 32.5, 210, 1.5, 'F');
  if (logoDataUri) {
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(149, 5, 45, 22, 2.5, 2.5, 'F');
    doc.addImage(logoDataUri, 'PNG', 151, 6, 41, 20);
  }
  doc.setTextColor(125, 211, 252);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  const headerTag = answerKey
    ? includeQuestionsWithAnswers
      ? 'ASSIGNMENT: QUESTIONS + ANSWERS'
      : 'TEACHER ANSWER KEY'
    : 'ASSIGNMENT: QUESTIONS ONLY';
  doc.text(`NATTON SKILLX JUNIOR  |  ${headerTag}`, 16, 12);
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14.5);
  doc.text(`Day ${lesson.dayNumber}: ${lesson.title.slice(0, 44)}`, 16, 23);
  yRef.y = 43;

  doc.setTextColor(71, 85, 105);
  doc.setFontSize(10);
  addWrappedText(doc, `${className} · ${subjectName} · Difficulty: ${assignment.difficulty || 'Standard'}`, 16, yRef, 178);

  const answerById = new Map<string, { section: string; answer: string; explanation?: string }>();
  if (answerKey?.answers?.length) {
    for (const item of answerKey.answers) {
      answerById.set(String(item.questionId || '').trim().toLowerCase(), item);
    }
  }

  const groups: Array<[string, Array<{ id: string; prompt: string; hint?: string }> | undefined]> = [
    ['A. Remember', assignment.remember],
    ['B. Understand', assignment.understand],
    ['C. Apply', assignment.apply],
    ['D. Think', assignment.think],
  ];

  if (answerKey && !includeQuestionsWithAnswers) {
    addSectionHeader(doc, 'Answer Key', yRef);
    for (const item of answerKey.answers || []) {
      doc.setFont('helvetica', 'bold');
      addWrappedText(doc, `[${item.questionId}] ${item.section}`, 16, yRef, 178);
      doc.setFont('helvetica', 'normal');
      addWrappedText(doc, `Answer: ${item.answer}`, 16, yRef, 178);
      if (item.explanation) {
        addWrappedText(doc, `Note: ${item.explanation}`, 16, yRef, 178);
      }
      yRef.y += 2;
    }
    if (answerKey.gradingNotes) {
      addSectionHeader(doc, 'Grading Guidance', yRef);
      addWrappedText(doc, answerKey.gradingNotes, 16, yRef, 178);
    }
  } else {
    if (!answerKey) {
      yRef.y += 2;
      doc.setDrawColor(203, 213, 225);
      doc.rect(16, yRef.y, 178, 11);
      doc.setFontSize(9.5);
      doc.setTextColor(51, 65, 85);
      doc.text('Student Name: ___________________________   Class: __________   Date: ____________', 20, yRef.y + 7);
      yRef.y += 16;
    }

    const matchedIds = new Set<string>();
    for (const [label, qs] of groups) {
      if (!qs?.length) continue;
      addSectionHeader(doc, label, yRef);
      for (const q of qs) {
        if (yRef.y > 258) {
          doc.addPage();
          yRef.y = 20;
        }
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(11, 27, 74);
        addWrappedText(doc, `${q.id}. ${q.prompt}`, 16, yRef, 178);
        doc.setFont('helvetica', 'normal');
        if (q.hint && !answerKey) {
          doc.setTextColor(100, 116, 139);
          addWrappedText(doc, `   Hint: ${q.hint}`, 16, yRef, 174);
          doc.setTextColor(30, 41, 59);
        }
        if (answerKey && includeQuestionsWithAnswers) {
          const key = String(q.id || '').trim().toLowerCase();
          const ans = answerById.get(key);
          if (ans) {
            matchedIds.add(key);
            doc.setFont('helvetica', 'bold');
            doc.setTextColor(21, 128, 61);
            addWrappedText(doc, `   Answer: ${ans.answer}`, 16, yRef, 174);
            if (ans.explanation) {
              doc.setFont('helvetica', 'italic');
              doc.setTextColor(71, 85, 105);
              addWrappedText(doc, `   Note: ${ans.explanation}`, 16, yRef, 174);
            }
            doc.setFont('helvetica', 'normal');
            doc.setTextColor(30, 41, 59);
          }
          yRef.y += 4;
        } else {
          yRef.y += 8;
        }
      }
    }

    if (answerKey && includeQuestionsWithAnswers) {
      const extras = (answerKey.answers || []).filter(
        (item) => !matchedIds.has(String(item.questionId || '').trim().toLowerCase())
      );
      if (extras.length > 0) {
        addSectionHeader(doc, 'Additional Answer Key Notes', yRef);
        for (const item of extras) {
          doc.setFont('helvetica', 'bold');
          doc.setTextColor(11, 27, 74);
          addWrappedText(doc, `[${item.questionId}] ${item.section}`, 16, yRef, 178);
          doc.setFont('helvetica', 'bold');
          doc.setTextColor(21, 128, 61);
          addWrappedText(doc, `   Answer: ${item.answer}`, 16, yRef, 174);
          if (item.explanation) {
            doc.setFont('helvetica', 'italic');
            doc.setTextColor(71, 85, 105);
            addWrappedText(doc, `   Note: ${item.explanation}`, 16, yRef, 174);
          }
          doc.setFont('helvetica', 'normal');
          doc.setTextColor(30, 41, 59);
          yRef.y += 3;
        }
      }
    }

    if (assignment.creativeActivity) {
      addSectionHeader(doc, 'E. Creative Activity', yRef);
      doc.setFont('helvetica', 'bold');
      addWrappedText(doc, assignment.creativeActivity.title, 16, yRef, 178);
      doc.setFont('helvetica', 'normal');
      addWrappedText(doc, assignment.creativeActivity.instructions, 16, yRef, 178);
      addWrappedText(doc, `Deliverable: ${assignment.creativeActivity.deliverable}`, 16, yRef, 178);
    }

    if (answerKey && includeQuestionsWithAnswers && answerKey.gradingNotes) {
      addSectionHeader(doc, 'Grading Guidance', yRef);
      addWrappedText(doc, answerKey.gradingNotes, 16, yRef, 178);
    }
  }

  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `NATTON SkillX Junior · Day ${lesson.dayNumber} · ${headerTag}`,
      16,
      289
    );
    doc.text(`Page ${i} of ${pageCount}`, 194, 289, { align: 'right' });
  }

  return Buffer.from(doc.output('arraybuffer'));
}

export interface ExportWeeklyWorksheet {
  title: string;
  weekLabel: string;
  topicsCovered: string[];
  totalMarks: number;
  instructions: string;
  wordBank?: string[];
  mcqs: Array<{ id: string; question: string; options: string[] }>;
  fillInTheBlanks: Array<{ id: string; prompt: string }>;
  trueFalse: Array<{ id: string; statement: string }>;
  matchFollowing: Array<{ id: string; columnA: string; columnB: string }>;
  shortQuestions: Array<{ id: string; prompt: string }>;
  applicationQuestions: Array<{ id: string; prompt: string }>;
}

export function buildWeeklyWorksheetPdfBuffer(
  worksheet: ExportWeeklyWorksheet,
  className: string,
  subjectName: string
): Buffer {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const logoDataUri = getCompanyLogoDataUri();
  const yRef = { y: 14 };

  const addFooter = () => {
    const pageCount = doc.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
      doc.setPage(i);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `NATTON SkillX Junior · ${className} · ${subjectName} · Sunday Weekly Worksheet (Questions Only)`,
        16,
        289
      );
      doc.text(`Page ${i} of ${pageCount}`, 194, 289, { align: 'right' });
    }
  };

  // Top Navy Header with Larger Company Logo
  doc.setFillColor(11, 27, 74);
  doc.rect(0, 0, 210, 35, 'F');
  doc.setFillColor(0, 168, 232);
  doc.rect(0, 33.5, 210, 1.5, 'F');
  if (logoDataUri) {
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(148, 5.5, 46, 22.5, 2.5, 2.5, 'F');
    doc.addImage(logoDataUri, 'PNG', 150, 6.75, 42, 20);
  }
  doc.setTextColor(125, 211, 252);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(`NATTON SKILLX JUNIOR  ·  ${worksheet.weekLabel.toUpperCase()}`, 16, 11.5);
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14.5);
  doc.text((worksheet.title || 'Sunday Weekly Assignment').slice(0, 44), 16, 20.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.2);
  doc.setTextColor(226, 232, 240);
  doc.text(`${className}  |  ${subjectName}  |  Total Marks: ${worksheet.totalMarks || 30}  |  Questions Only`, 16, 28);

  yRef.y = 41;

  // Student Info Box
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(16, yRef.y, 178, 16, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(11, 27, 74);
  doc.text('Student Name: _________________________________', 20, yRef.y + 6.5);
  doc.text('Date: ______________', 135, yRef.y + 6.5);
  doc.text('Class / Sec: _______________', 20, yRef.y + 12.5);
  doc.text('Roll No: __________', 90, yRef.y + 12.5);
  doc.text('Score: _____ / ' + String(worksheet.totalMarks || 30), 145, yRef.y + 12.5);
  yRef.y += 22;

  // Instructions & Topics Covered
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  if (worksheet.instructions) {
    addWrappedText(doc, `Instructions: ${worksheet.instructions}`, 16, yRef, 178, 5);
  }
  if (worksheet.topicsCovered?.length) {
    addWrappedText(doc, `Topics Covered: ${worksheet.topicsCovered.join(' · ')}`, 16, yRef, 178, 5);
  }
  yRef.y += 2;

  // Section A: Multiple Choice Questions (MCQs)
  if (worksheet.mcqs?.length) {
    addSectionHeader(doc, 'Section A — Multiple Choice Questions (Tick the Correct Option)', yRef);
    worksheet.mcqs.forEach((q, idx) => {
      if (yRef.y > 255) {
        doc.addPage();
        yRef.y = 20;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);
      addWrappedText(doc, `${idx + 1}. ${q.question}`, 16, yRef, 178, 5.5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(51, 65, 85);
      const labels = ['A', 'B', 'C', 'D'];
      (q.options || []).slice(0, 4).forEach((opt, oi) => {
        addWrappedText(doc, `   ( ${labels[oi] || oi + 1} )  ${opt}`, 18, yRef, 172, 5);
      });
      yRef.y += 2.5;
    });
  }

  // Section B: Fill in the Blanks
  if (worksheet.fillInTheBlanks?.length) {
    addSectionHeader(doc, 'Section B — Fill in the Blanks', yRef);
    if (worksheet.wordBank?.length) {
      doc.setFillColor(240, 249, 255);
      doc.setDrawColor(186, 230, 253);
      doc.roundedRect(16, yRef.y, 178, 10, 1.5, 1.5, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(3, 105, 161);
      doc.text(`Word Bank:  ${worksheet.wordBank.join('   |   ')}`, 19, yRef.y + 6.3, { maxWidth: 172 });
      yRef.y += 14;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.setTextColor(30, 41, 59);
    }
    worksheet.fillInTheBlanks.forEach((item, idx) => {
      addWrappedText(doc, `${idx + 1}. ${item.prompt}`, 16, yRef, 178, 6.2);
      yRef.y += 1.5;
    });
  }

  // Section C: True or False
  if (worksheet.trueFalse?.length) {
    addSectionHeader(doc, 'Section C — Write True or False', yRef);
    worksheet.trueFalse.forEach((item, idx) => {
      addWrappedText(doc, `${idx + 1}. ${item.statement}   [ _____________ ]`, 16, yRef, 178, 6.2);
      yRef.y += 1.2;
    });
  }

  // Section D: Match the Following
  if (worksheet.matchFollowing?.length) {
    addSectionHeader(doc, 'Section D — Match the Following', yRef);
    if (yRef.y > 240) {
      doc.addPage();
      yRef.y = 20;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(11, 27, 74);
    doc.text('Column A', 18, yRef.y);
    doc.text('Column B', 106, yRef.y);
    yRef.y += 5;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(30, 41, 59);
    const colLetters = ['a', 'b', 'c', 'd', 'e', 'f'];
    worksheet.matchFollowing.forEach((pair, idx) => {
      if (yRef.y > 270) {
        doc.addPage();
        yRef.y = 20;
      }
      const leftLines = doc.splitTextToSize(`${idx + 1}. ${pair.columnA}`, 80) as string[];
      const rightLines = doc.splitTextToSize(`${colLetters[idx] || idx + 1}) ${pair.columnB}`, 82) as string[];
      const maxLines = Math.max(leftLines.length, rightLines.length);
      for (let li = 0; li < maxLines; li++) {
        if (leftLines[li]) doc.text(leftLines[li], 18, yRef.y);
        if (rightLines[li]) doc.text(rightLines[li], 106, yRef.y);
        yRef.y += 5.5;
      }
      yRef.y += 1.5;
    });
  }

  // Section E: Short Answer Questions
  if (worksheet.shortQuestions?.length) {
    addSectionHeader(doc, 'Section E — Short Answer Questions', yRef);
    worksheet.shortQuestions.forEach((q, idx) => {
      if (yRef.y > 250) {
        doc.addPage();
        yRef.y = 20;
      }
      addWrappedText(doc, `${idx + 1}. ${q.prompt}`, 16, yRef, 178, 5.8);
      yRef.y += 2;
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.3);
      doc.line(18, yRef.y + 4, 192, yRef.y + 4);
      doc.line(18, yRef.y + 11, 192, yRef.y + 11);
      yRef.y += 15;
    });
  }

  // Section F: Example & Practical Application Questions
  if (worksheet.applicationQuestions?.length) {
    addSectionHeader(doc, 'Section F — Application & Real-Life Example Questions', yRef);
    worksheet.applicationQuestions.forEach((q, idx) => {
      if (yRef.y > 246) {
        doc.addPage();
        yRef.y = 20;
      }
      addWrappedText(doc, `${idx + 1}. ${q.prompt}`, 16, yRef, 178, 5.8);
      yRef.y += 2;
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.3);
      doc.line(18, yRef.y + 4, 192, yRef.y + 4);
      doc.line(18, yRef.y + 11, 192, yRef.y + 11);
      doc.line(18, yRef.y + 18, 192, yRef.y + 18);
      yRef.y += 22;
    });
  }

  // Weekend reminder box for Saturday homework & Sunday pre-class reading
  if (yRef.y > 258) {
    doc.addPage();
    yRef.y = 20;
  }
  yRef.y += 4;
  doc.setFillColor(255, 247, 237);
  doc.setDrawColor(253, 186, 116);
  doc.roundedRect(16, yRef.y, 178, 16, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(194, 65, 12);
  doc.text('Weekend Prep Reminder (Saturday & Sunday 4:00 PM – 6:00 PM)', 20, yRef.y + 5.8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(51, 65, 85);
  doc.text(
    'Complete your Saturday homework and read through next Sunday’s topic story & key terms BEFORE coming to class.',
    20,
    yRef.y + 11.5,
    { maxWidth: 170 }
  );

  addFooter();
  return Buffer.from(doc.output('arraybuffer'));
}

function cleanPptText(val: unknown): string {
  if (val === null || val === undefined) return '';
  let raw = '';
  if (typeof val === 'string') {
    raw = val;
  } else if (Array.isArray(val)) {
    raw = val.map((item) => cleanPptText(item)).filter(Boolean).join('; ');
  } else if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if (obj.title && obj.description) {
      raw = `${String(obj.title)}: ${String(obj.description)}`;
    } else if (obj.text) {
      raw = String(obj.text);
    } else if (obj.term && obj.definition) {
      raw = `${String(obj.term)}: ${String(obj.definition)}`;
    } else {
      raw = Object.values(obj).filter((v) => typeof v === 'string').join(' — ');
    }
  } else {
    raw = String(val);
  }
  return raw
    .replace(/\r\n?/g, '\n')
    // Strip XML 1.0 invalid control characters that break email/Office PPTX parsers
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function estimateWrappedLines(text: string, fontSizePt: number, boxWidthIn: number, isBold = false): number {
  const charWidthIn = ((isBold ? 0.59 : 0.54) * fontSizePt) / 72;
  const charsPerLine = Math.max(8, Math.floor(boxWidthIn / Math.max(0.03, charWidthIn)));
  let total = 0;
  for (const para of text.split('\n')) {
    const trimmed = para.trim();
    if (!trimmed) {
      total += 0.6;
      continue;
    }
    const words = trimmed.split(/\s+/);
    let lineLen = 0;
    let lines = 1;
    for (const word of words) {
      if (lineLen === 0) {
        if (word.length > charsPerLine) {
          lines += Math.floor((word.length - 1) / charsPerLine);
          lineLen = ((word.length - 1) % charsPerLine) + 1;
        } else {
          lineLen = word.length;
        }
      } else if (lineLen + 1 + word.length <= charsPerLine) {
        lineLen += 1 + word.length;
      } else {
        lines += 1;
        if (word.length > charsPerLine) {
          lines += Math.floor((word.length - 1) / charsPerLine);
          lineLen = ((word.length - 1) % charsPerLine) + 1;
        } else {
          lineLen = word.length;
        }
      }
    }
    total += lines;
  }
  return Math.max(1, total);
}

function fitFontSizeForBox(
  paragraphs: string[],
  boxWidthIn: number,
  boxHeightIn: number,
  opts: {
    maxPt: number;
    minPt: number;
    lineHeight?: number;
    paraSpaceAfterPt?: number;
    isBold?: boolean;
    hasBullets?: boolean;
  }
): number {
  const clean = paragraphs.map((p) => cleanPptText(p)).filter(Boolean);
  if (!clean.length) return opts.maxPt;
  const lineHeight = opts.lineHeight ?? 1.28;
  const spaceAfterIn = (opts.paraSpaceAfterPt ?? 4) / 72;
  const effectiveW = Math.max(0.5, boxWidthIn - (opts.hasBullets ? 0.34 : 0.08));
  const safeH = Math.max(0.2, boxHeightIn * 0.94);

  for (let pt = opts.maxPt; pt >= opts.minPt; pt = Math.round((pt - 0.5) * 10) / 10) {
    let totalH = 0;
    for (let i = 0; i < clean.length; i++) {
      const lines = estimateWrappedLines(clean[i], pt, effectiveW, Boolean(opts.isBold));
      totalH += (lines * pt * lineHeight) / 72;
      if (i < clean.length - 1) totalH += spaceAfterIn;
    }
    if (totalH <= safeH) return pt;
  }
  return opts.minPt;
}

function normalizePptImageDataUri(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  // Gmail, Outlook, and desktop PowerPoint reliably render PNG, JPEG, and GIF inside PPTX (not WebP)
  const match = trimmed.match(/^data:image\/(png|jpeg|jpg|gif);base64,(.+)$/is);
  if (!match) return null;
  const mime = match[1].toLowerCase() === 'jpg' ? 'jpeg' : match[1].toLowerCase();
  const payload = match[2].replace(/\s+/g, '');
  if (!payload) return null;
  return `data:image/${mime};base64,${payload}`;
}

async function deduplicatePptxMedia(buffer: Buffer): Promise<Buffer> {
  try {
    const zip = await JSZip.loadAsync(buffer);
    const mediaPaths = Object.keys(zip.files)
      .filter((name) => name.startsWith('ppt/media/') && !zip.files[name].dir)
      .sort();

    if (mediaPaths.length <= 1) return buffer;

    const hashToCanonicalFile = new Map<string, string>();
    const renameMap = new Map<string, string>();

    for (const fullPath of mediaPaths) {
      const fileEntry = zip.file(fullPath);
      if (!fileEntry) continue;
      const data = await fileEntry.async('nodebuffer');
      const hash = crypto.createHash('sha256').update(data).digest('hex');
      const fileName = fullPath.slice('ppt/media/'.length);
      const existing = hashToCanonicalFile.get(hash);
      if (existing) {
        renameMap.set(fileName, existing);
        zip.remove(fullPath);
      } else {
        hashToCanonicalFile.set(hash, fileName);
      }
    }

    if (renameMap.size === 0) return buffer;

    const relPaths = Object.keys(zip.files).filter(
      (name) => name.startsWith('ppt/') && name.endsWith('.rels') && !zip.files[name].dir
    );
    for (const relPath of relPaths) {
      const relFile = zip.file(relPath);
      if (!relFile) continue;
      const xml = await relFile.async('string');
      let updated = xml;
      for (const [dupName, canonicalName] of renameMap.entries()) {
        const escaped = dupName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        updated = updated.replace(
          new RegExp(`(Target="(?:\\.\\.\\/|\\/ppt\\/)?media\\/)${escaped}(")`, 'g'),
          `$1${canonicalName}$2`
        );
      }
      if (updated !== xml) {
        zip.file(relPath, updated);
      }
    }

    return await zip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });
  } catch {
    return buffer;
  }
}

export async function buildPptxBuffer(
  lesson: ExportLesson,
  ppt: ExportPpt,
  className: string,
  subjectName: string
): Promise<Buffer> {
  const pres = new PptxGenJS();
  const FONT = 'Arial';
  pres.layout = 'LAYOUT_16x9';
  pres.author = 'NATTON SkillX Junior';
  pres.title = cleanPptText(`${lesson.chapterName ? `${lesson.chapterName} — ` : ''}${lesson.title}`);
  pres.theme = { headFontFace: FONT, bodyFontFace: FONT };

  const logoDataUri = normalizePptImageDataUri(getCompanyLogoDataUri());
  const accentPalette = ['0284C7', 'F15A29', '65A30D', 'D97706'];
  const totalSlides = ppt.slides.length;
  const safeClass = cleanPptText(className || 'Class 4');
  const safeSubject = cleanPptText(subjectName || 'Artificial Intelligence');
  const safeChapter = cleanPptText(lesson.chapterName || '');

  const layoutMeta: Record<string, { label: string; color: string; bg: string; boxBg: string; boxLine: string }> = {
    definition: { label: 'DETAILED DEFINITION', color: '0284C7', bg: 'F0F9FF', boxBg: 'E0F2FE', boxLine: '7DD3FC' },
    example: { label: 'REAL-WORLD EXAMPLE', color: '0D9488', bg: 'F0FDFA', boxBg: 'CCFBF1', boxLine: '5EEAD4' },
    question: { label: 'ASK THE CLASS · ANSWERS AT END', color: 'D97706', bg: 'FFFBEB', boxBg: 'FEF3C7', boxLine: 'FCD34D' },
    answer_key: { label: 'ANSWER KEY · REVEAL', color: '059669', bg: 'ECFDF5', boxBg: 'D1FAE5', boxLine: '6EE7B7' },
    story: { label: 'STORY BEHIND IT', color: '7C3AED', bg: 'F5F3FF', boxBg: 'EDE9FE', boxLine: 'C4B5FD' },
    recap: { label: 'CHAPTER RECAP', color: '0B1B4A', bg: 'F8FAFC', boxBg: 'E2E8F0', boxLine: 'CBD5E1' },
    activity: { label: 'HANDS-ON ACTIVITY', color: 'EA580C', bg: 'FFF7ED', boxBg: 'FFEDD5', boxLine: 'FDBA74' },
  };

  for (let slideIdx = 0; slideIdx < ppt.slides.length; slideIdx++) {
    const slideData = ppt.slides[slideIdx];
    const slide = pres.addSlide();
    const rawNum = Number(slideData.slideNumber);
    const slideNum = Number.isFinite(rawNum) && rawNum > 0 ? Math.round(rawNum) : slideIdx + 1;
    const layoutKey = String(slideData.layoutType || '').toLowerCase();
    const cleanTitle = cleanPptText(slideData.title || `Day ${lesson.dayNumber}: ${lesson.title}`);
    const cleanBullets = (Array.isArray(slideData.bullets) ? slideData.bullets : [])
      .map((b) => cleanPptText(b))
      .filter(Boolean);
    const cleanVisualCue = cleanPptText(slideData.visualCue || '');
    const cleanTakeaway = cleanPptText(slideData.takeaway || '');
    const cleanNotes = cleanPptText(slideData.speakerNotes || '');

    const isCover = slideNum === 1 || slideIdx === 0 || layoutKey === 'cover';
    const isQuestion =
      layoutKey === 'question' || /ask the class|check question|challenge question/i.test(cleanTitle);
    const isAnswerKey = layoutKey === 'answer_key' || /answer key/i.test(cleanTitle);
    const meta =
      layoutMeta[isAnswerKey ? 'answer_key' : isQuestion ? 'question' : layoutKey] || null;
    const accent = meta?.color || accentPalette[(slideNum - 1) % accentPalette.length];

    const slideVisualKey = resolveExportSlideVisualKey({
      ...slideData,
      slideNumber: slideNum,
      title: cleanTitle,
      bullets: cleanBullets,
      visualCue: cleanVisualCue,
    });
    const customDataUri = normalizePptImageDataUri(slideData.imageUrl);
    const slideImageUri = customDataUri || normalizePptImageDataUri(getSlideImageDataUri(slideVisualKey));

    if (isCover) {
      slide.background = { color: '0B1B4A' };
      slide.addShape(pres.ShapeType.rect, { x: 0, y: 5.26, w: 10, h: 0.365, fill: { color: '00A8E8' } });

      // Crisp rounded badge containing the company logo on cover slide
      if (logoDataUri) {
        slide.addShape(pres.ShapeType.roundRect, {
          x: 7.05, y: 0.24, w: 2.35, h: 1.08,
          fill: { color: 'FFFFFF' },
          line: { color: '38BDF8', width: 1 },
          rectRadius: 0.12,
        });
        slide.addImage({
          data: logoDataUri,
          x: 7.18, y: 0.31, w: 2.09, h: 0.94,
          sizing: { type: 'contain', w: 2.09, h: 0.94 },
        });
      }

      const coverTextW = slideImageUri ? 5.22 : 8.6;
      const coverHeader = `NATTON SKILLX JUNIOR  ·  ${safeClass.toUpperCase()}  ·  ${safeSubject.toUpperCase()}`;
      const coverHeaderW = logoDataUri ? 6.25 : 8.6;
      slide.addText(coverHeader, {
        x: 0.65,
        y: 0.56,
        w: coverHeaderW,
        h: 0.44,
        fontFace: FONT,
        fontSize: fitFontSizeForBox([coverHeader], coverHeaderW, 0.44, {
          maxPt: 10.5,
          minPt: 7.5,
          isBold: true,
        }),
        color: '7DD3FC',
        bold: true,
        wrap: true,
        fit: 'shrink',
        valign: 'middle',
        margin: [0, 0, 0, 0],
      });

      const coverTitleFont = fitFontSizeForBox([cleanTitle], coverTextW, 1.38, {
        maxPt: slideImageUri ? 26 : 31,
        minPt: 15,
        lineHeight: 1.18,
        isBold: true,
      });
      slide.addText(cleanTitle, {
        x: 0.65,
        y: 1.14,
        w: coverTextW,
        h: 1.38,
        fontFace: FONT,
        fontSize: coverTitleFont,
        color: 'FFFFFF',
        bold: true,
        wrap: true,
        fit: 'shrink',
        valign: 'middle',
        margin: [0, 0, 0, 0],
      });

      let agendaTopY = 2.66;
      if (safeChapter) {
        const chapFont = fitFontSizeForBox([safeChapter], coverTextW, 0.46, {
          maxPt: 13.5,
          minPt: 9,
          lineHeight: 1.2,
        });
        slide.addText(safeChapter, {
          x: 0.65,
          y: 2.58,
          w: coverTextW,
          h: 0.46,
          fontFace: FONT,
          fontSize: chapFont,
          color: 'CBD5E1',
          wrap: true,
          fit: 'shrink',
          valign: 'top',
          margin: [0, 0, 0, 0],
        });
        agendaTopY = 3.12;
      }

      if (cleanBullets.length) {
        const agendaH = Math.max(0.9, 4.56 - agendaTopY);
        const agendaSpace = cleanBullets.length > 5 ? 2.5 : 4;
        const agendaFont = fitFontSizeForBox(cleanBullets, coverTextW, agendaH, {
          maxPt: 12,
          minPt: 8.5,
          lineHeight: 1.25,
          paraSpaceAfterPt: agendaSpace,
          hasBullets: true,
        });
        const agendaItems = cleanBullets.map((b, idx) => ({
          text: b,
          options: {
            bullet: true,
            breakLine: idx < cleanBullets.length - 1,
            fontFace: FONT,
            fontSize: agendaFont,
            color: 'E2E8F0',
            paraSpaceAfter: agendaSpace,
          },
        }));
        slide.addText(agendaItems, {
          x: 0.65,
          y: agendaTopY,
          w: coverTextW,
          h: agendaH,
          valign: 'top',
          wrap: true,
          fit: 'shrink',
          margin: [2, 2, 2, 2],
        });
      }

      if (slideImageUri) {
        slide.addShape(pres.ShapeType.roundRect, {
          x: 6.08, y: 1.48, w: 3.32, h: 2.52,
          fill: { color: 'FFFFFF' },
          line: { color: '38BDF8', width: 1.5 },
          rectRadius: 0.14,
        });
        slide.addImage({
          data: slideImageUri,
          x: 6.18, y: 1.56, w: 3.12, h: 2.36,
          sizing: { type: 'contain', w: 3.12, h: 2.36 },
        });
        if (cleanVisualCue) {
          slide.addText(cleanVisualCue, {
            x: 6.08,
            y: 4.06,
            w: 3.32,
            h: 0.50,
            fontFace: FONT,
            fontSize: fitFontSizeForBox([cleanVisualCue], 3.32, 0.50, {
              maxPt: 8.5,
              minPt: 6.5,
              lineHeight: 1.18,
            }),
            color: 'BAE6FD',
            italic: true,
            align: 'center',
            valign: 'top',
            wrap: true,
            fit: 'shrink',
            margin: [1, 2, 1, 2],
          });
        }
      }

      if (cleanTakeaway) {
        slide.addText(cleanTakeaway, {
          x: 0.65,
          y: 4.66,
          w: 8.7,
          h: 0.48,
          fontFace: FONT,
          fontSize: fitFontSizeForBox([cleanTakeaway], 8.7, 0.48, {
            maxPt: 11.5,
            minPt: 8,
            lineHeight: 1.2,
          }),
          color: 'FBB03B',
          italic: true,
          wrap: true,
          fit: 'shrink',
          valign: 'middle',
          margin: [0, 0, 0, 0],
        });
      }

      slide.addText(`NATTON SkillX Junior  ·  Slide ${slideNum} of ${totalSlides}`, {
        x: 0.65,
        y: 5.31,
        w: 8.7,
        h: 0.25,
        fontFace: FONT,
        fontSize: 9,
        color: 'FFFFFF',
        bold: true,
        fit: 'shrink',
        margin: [0, 0, 0, 0],
      });
    } else {
      slide.background = { color: meta?.bg || 'F8FAFC' };
      slide.addShape(pres.ShapeType.rect, { x: 0, y: 0, w: 10, h: 0.12, fill: { color: accent } });

      // Company logo in crisp white frame top-right on EVERY slide
      if (logoDataUri) {
        slide.addShape(pres.ShapeType.roundRect, {
          x: 7.56, y: 0.18, w: 1.88, h: 0.92,
          fill: { color: 'FFFFFF' },
          line: { color: meta?.boxLine || 'CBD5E1', width: 0.75 },
          rectRadius: 0.1,
        });
        slide.addImage({
          data: logoDataUri,
          x: 7.66, y: 0.24, w: 1.68, h: 0.80,
          sizing: { type: 'contain', w: 1.68, h: 0.80 },
        });
      }

      const headerW = logoDataUri ? 6.8 : 8.8;
      const kickerText = `${meta ? `${meta.label}  ·  ` : ''}SLIDE ${slideNum} OF ${totalSlides}  ·  ${safeClass.toUpperCase()}`;
      slide.addText(kickerText, {
        x: 0.6,
        y: 0.20,
        w: headerW,
        h: 0.26,
        fontFace: FONT,
        fontSize: fitFontSizeForBox([kickerText], headerW, 0.26, {
          maxPt: 9.2,
          minPt: 7,
          isBold: true,
        }),
        color: meta ? meta.color : '64748B',
        bold: true,
        wrap: true,
        fit: 'shrink',
        valign: 'middle',
        margin: [0, 0, 0, 0],
      });

      slide.addText(cleanTitle, {
        x: 0.6,
        y: 0.48,
        w: headerW,
        h: 0.76,
        fontFace: FONT,
        fontSize: fitFontSizeForBox([cleanTitle], headerW, 0.76, {
          maxPt: 20.5,
          minPt: 12.5,
          lineHeight: 1.16,
          isBold: true,
        }),
        color: '0B1B4A',
        bold: true,
        wrap: true,
        fit: 'shrink',
        valign: 'middle',
        margin: [0, 0, 0, 0],
      });

      const hasRightPanel = Boolean(slideImageUri || cleanVisualCue);
      const bulletW = hasRightPanel ? 5.65 : 8.82;
      const bulletInnerW = bulletW - 0.36;
      const bulletInnerH = 3.00;
      const isPlainList = isQuestion || isAnswerKey;
      const maxBulletPt = isPlainList ? 12.5 : cleanBullets.length > 4 ? 12 : 13.5;
      const paraSpace = isPlainList
        ? cleanBullets.length > 3 ? 5 : 8
        : cleanBullets.length > 5 ? 3 : 5.5;
      const bulletFont = fitFontSizeForBox(cleanBullets, bulletInnerW, bulletInnerH, {
        maxPt: maxBulletPt,
        minPt: 8.5,
        lineHeight: 1.26,
        paraSpaceAfterPt: paraSpace,
        hasBullets: !isPlainList,
      });

      // Use explicit breakLine on every paragraph except the last so PptxGenJS emits valid separate <a:p> nodes
      const bulletItems = cleanBullets.map((b, idx) => ({
        text: b,
        options: {
          bullet: !isPlainList,
          breakLine: idx < cleanBullets.length - 1,
          fontFace: FONT,
          fontSize: bulletFont,
          color: '1E293B',
          paraSpaceAfter: paraSpace,
        },
      }));

      if (bulletItems.length) {
        slide.addShape(pres.ShapeType.roundRect, {
          x: 0.58, y: 1.34, w: bulletW, h: 3.26,
          fill: { color: 'FFFFFF' },
          line: { color: meta?.boxLine || 'E2E8F0', width: 1 },
          rectRadius: 0.08,
        });
        slide.addText(bulletItems, {
          x: 0.76,
          y: 1.46,
          w: bulletInnerW,
          h: bulletInnerH,
          valign: 'top',
          wrap: true,
          fit: 'shrink',
          margin: [2, 2, 2, 2],
        });
      }

      if (hasRightPanel) {
        slide.addShape(pres.ShapeType.roundRect, {
          x: 6.45, y: 1.34, w: 2.95, h: 3.26,
          fill: { color: meta?.boxBg || 'FFFFFF' },
          line: { color: meta?.boxLine || 'CBD5E1', width: 1 },
          rectRadius: 0.1,
        });
        if (slideImageUri) {
          slide.addImage({
            data: slideImageUri,
            x: 6.57, y: 1.44, w: 2.71, h: 1.98,
            sizing: { type: 'contain', w: 2.71, h: 1.98 },
          });
          const captionText =
            cleanVisualCue ||
            (isQuestion
              ? 'Think carefully and discuss with your class!'
              : isAnswerKey
                ? 'Compare with your answers!'
                : cleanTitle);
          slide.addText(captionText, {
            x: 6.59,
            y: 3.48,
            w: 2.67,
            h: 1.04,
            fontFace: FONT,
            fontSize: fitFontSizeForBox([captionText], 2.67, 1.04, {
              maxPt: 9.2,
              minPt: 7,
              lineHeight: 1.2,
            }),
            color: '334155',
            italic: !cleanVisualCue,
            valign: 'top',
            wrap: true,
            fit: 'shrink',
            margin: [1, 2, 1, 2],
          });
        } else {
          slide.addText(
            isQuestion ? 'CLASS DISCUSSION TIP' : isAnswerKey ? 'TEACHER NOTE' : 'VISUAL IDEA',
            {
              x: 6.65,
              y: 1.54,
              w: 2.55,
              h: 0.28,
              fontFace: FONT,
              fontSize: 9,
              color: accent,
              bold: true,
              margin: [0, 0, 0, 0],
            }
          );
          slide.addText(cleanVisualCue, {
            x: 6.65,
            y: 1.88,
            w: 2.55,
            h: 2.56,
            fontFace: FONT,
            fontSize: fitFontSizeForBox([cleanVisualCue], 2.55, 2.56, {
              maxPt: 11,
              minPt: 7.5,
              lineHeight: 1.24,
            }),
            color: '334155',
            valign: 'top',
            wrap: true,
            fit: 'shrink',
            margin: [1, 2, 1, 2],
          });
        }
      }

      const takeawayText =
        cleanTakeaway ||
        (isQuestion ? 'Think carefully! Answers are revealed on the Answer Key slides at the end.' : '');
      if (takeawayText) {
        const fullTakeaway = `${isQuestion ? 'Reminder' : isAnswerKey ? 'Check' : 'Key Takeaway'}: ${takeawayText}`;
        slide.addShape(pres.ShapeType.rect, {
          x: 0.58, y: 4.71, w: 8.82, h: 0.51, fill: { color: meta?.boxBg || 'E0F2FE' },
        });
        slide.addText(fullTakeaway, {
          x: 0.74,
          y: 4.75,
          w: 8.50,
          h: 0.43,
          fontFace: FONT,
          fontSize: fitFontSizeForBox([fullTakeaway], 8.50, 0.43, {
            maxPt: 10.5,
            minPt: 7.5,
            lineHeight: 1.18,
            isBold: true,
          }),
          color: '0B1B4A',
          bold: true,
          wrap: true,
          fit: 'shrink',
          valign: 'middle',
          margin: [0, 0, 0, 0],
        });
      }

      // Consistent company brand footer on every slide
      const footerText = `NATTON SkillX Junior  ·  ${safeSubject}${safeChapter ? `  ·  ${safeChapter}` : ''}`;
      slide.addText(footerText, {
        x: 0.6,
        y: 5.30,
        w: 7.55,
        h: 0.25,
        fontFace: FONT,
        fontSize: fitFontSizeForBox([footerText], 7.55, 0.25, {
          maxPt: 8.5,
          minPt: 6.5,
        }),
        color: '64748B',
        wrap: false,
        fit: 'shrink',
        valign: 'middle',
        margin: [0, 0, 0, 0],
      });
      slide.addText(`${slideNum} / ${totalSlides}`, {
        x: 8.25,
        y: 5.30,
        w: 1.15,
        h: 0.25,
        fontFace: FONT,
        fontSize: 8.5,
        color: '64748B',
        align: 'right',
        valign: 'middle',
        margin: [0, 0, 0, 0],
      });
    }

    if (cleanNotes) {
      slide.addNotes(cleanNotes);
    }
  }

  const out = await pres.write({ outputType: 'nodebuffer' });
  const rawBuffer = Buffer.from(out as Uint8Array);
  return await deduplicatePptxMedia(rawBuffer);
}

export function buildVideoScriptText(lesson: ExportLesson, video: ExportVideo, className: string, subjectName: string): string {
  const lines = [
    `NATTON SKILLX JUNIOR — FUTURE VIDEO SCRIPT`,
    `Class: ${className} | Subject: ${subjectName}`,
    `Day ${lesson.dayNumber}: ${lesson.title}`,
    `Estimated Duration: ${video.durationMinutes || 5} minutes`,
    `Voiceover Tone: ${video.voiceoverTone || 'Warm, curious, age-appropriate teacher voice'}`,
    ``,
    `==========================================================`,
    ``,
  ];
  for (const s of video.scenes || []) {
    lines.push(`SCENE ${s.sceneNumber} — ${s.stage.toUpperCase()} (${s.durationSec}s)`);
    lines.push(`Visual: ${s.visualDescription}`);
    lines.push(`On-Screen Text: ${s.onScreenText}`);
    lines.push(`Narration: ${s.narration}`);
    lines.push(``);
  }
  return lines.join('\n');
}

export async function buildLessonZipBuffer(params: {
  lesson: ExportLesson;
  className: string;
  subjectName: string;
  ppt?: ExportPpt | null;
  assignment?: ExportAssignment | null;
  answerKey?: ExportAnswerKey | null;
  video?: ExportVideo | null;
  includeQuizAnswers?: boolean;
}): Promise<Buffer> {
  const zip = new JSZip();
  const slug = `Day_${params.lesson.dayNumber}_${params.lesson.title.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 40)}`;

  const theoryPdf = buildTheoryPdfBuffer(params.lesson, params.className, params.subjectName);
  zip.file(`${slug}_Theory.pdf`, theoryPdf);

  if (params.lesson.quizQuestions?.length) {
    zip.file(
      `${slug}_Quiz_Questions.pdf`,
      buildQuizPdfBuffer(params.lesson, params.className, params.subjectName, false)
    );
    if (params.includeQuizAnswers) {
      zip.file(
        `${slug}_Quiz_Questions_and_Answers.pdf`,
        buildQuizPdfBuffer(params.lesson, params.className, params.subjectName, true)
      );
    }
  }

  if (params.ppt?.slides?.length) {
    const pptxBuf = await buildPptxBuffer(params.lesson, params.ppt, params.className, params.subjectName);
    zip.file(`${slug}_Slides.pptx`, pptxBuf);
  }

  if (params.assignment) {
    const assignmentPdf = buildAssignmentPdfBuffer(
      params.lesson,
      params.assignment,
      params.className,
      params.subjectName,
      null,
      false
    );
    zip.file(`${slug}_Assignment_Questions.pdf`, assignmentPdf);

    if (params.answerKey?.answers?.length) {
      const answerPdf = buildAssignmentPdfBuffer(
        params.lesson,
        params.assignment,
        params.className,
        params.subjectName,
        params.answerKey,
        true
      );
      zip.file(`${slug}_Assignment_Questions_and_Answers.pdf`, answerPdf);
    }
  }

  if (params.video?.scenes?.length) {
    zip.file(
      `${slug}_Video_Script.txt`,
      buildVideoScriptText(params.lesson, params.video, params.className, params.subjectName)
    );
  }

  return await zip.generateAsync({ type: 'nodebuffer' });
}
