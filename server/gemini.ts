import { GoogleGenAI } from '@google/genai';

export const geminiClient = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const MODEL_NAME = 'gemini-3.5-flash-lite';

const CLASS_GUIDES: Record<string, string> = {
  '4': 'Class 4 (ages 9–10, Beginner): Use very simple everyday words, cheerful short stories, playful relatable examples (games, cartoons, family phone, pets, school), and very short sentences. NEVER use Class 8/9 or university jargon like "neural network backpropagation" or "stochastic gradient".',
  '5': 'Class 5 (ages 10–11, Beginner to Basic Intermediate): Use simple crisp definitions, familiar daily situations, slightly richer examples, and fun hands-on activities. Avoid dense jargon.',
  '6': 'Class 6 (ages 11–12, Intermediate Foundation): Use clear structured explanations, simple comparisons (e.g. humans vs machines), practical school/home examples, and logical steps.',
  '7': 'Class 7 (ages 12–13, Intermediate): Use deeper conceptual understanding, real-world system examples (maps, spam filters, smart sensors), and cause-and-effect reasoning questions.',
  '8': 'Class 8 (ages 13–14, Intermediate to Advanced School): Introduce proper technical vocabulary with clear plain-English meanings, mini case studies, structured problem-solving, and ethical awareness.',
  '9': 'Class 9 (ages 14–15, Advanced School): Provide strong technical clarity, real industry case studies, analytical reasoning, system thinking, limitations, and responsible innovation perspectives.',
};

export function getClassGuide(className: string): string {
  const numMatch = className.match(/\d+/);
  const grade = numMatch ? numMatch[0] : '6';
  return CLASS_GUIDES[grade] || CLASS_GUIDES['6'];
}

function stripCodeFences(text: string): string {
  const trimmed = text.trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch) {
    return fenceMatch[1].trim();
  }
  return trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

function extractTextFromInteraction(interaction: unknown): string {
  if (!interaction || typeof interaction !== 'object') return '';
  const obj = interaction as {
    output_text?: unknown;
    steps?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
  };
  if (typeof obj.output_text === 'string' && obj.output_text.trim()) {
    return obj.output_text;
  }
  if (Array.isArray(obj.steps)) {
    const chunks: string[] = [];
    for (const step of obj.steps) {
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        for (const block of step.content) {
          if (block?.type === 'text' && typeof block.text === 'string') {
            chunks.push(block.text);
          }
        }
      }
    }
    return chunks.join('');
  }
  return '';
}

function parseJsonResponse<T>(raw: string | undefined): T {
  const text = stripCodeFences(raw || '');
  if (!text) {
    throw new Error('The AI service returned an empty response. Please try again.');
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(text.slice(start, end + 1)) as T;
      } catch (innerErr) {
        console.error('[AI JSON Parse Failed - sliced]', {
          length: text.length,
          head: text.slice(0, 300),
          tail: text.slice(-300),
          error: innerErr instanceof Error ? innerErr.message : String(innerErr),
        });
        throw new Error('Could not parse structured AI response. Please retry.');
      }
    }
    console.error('[AI JSON Parse Failed - no braces]', {
      length: text.length,
      head: text.slice(0, 300),
      tail: text.slice(-300),
    });
    throw new Error('Could not parse structured AI response. Please retry.');
  }
}

export interface AnalyzeSyllabusInput {
  fileName: string;
  fileType: string;
  textContent: string;
  base64Pdf?: string;
  className: string;
  subjectName: string;
  academicYear: string;
  teachingHoursPerWeek: number;
  targetDays?: number;
  classDays?: string[];
  startTime?: string;
  endTime?: string;
  sessionHours?: number;
  onProgress?: (charsReceived: number) => void;
}

const SYLLABUS_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    academicYear: { type: 'string' },
    className: { type: 'string' },
    subjectName: { type: 'string' },
    board: { type: 'string' },
    extractedSummary: { type: 'string' },
    recommendedTotalDays: { type: 'integer' },
    chapters: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          chapterNumber: { type: 'integer' },
          chapterName: { type: 'string' },
          description: { type: 'string' },
          learningObjectives: { type: 'array', items: { type: 'string' } },
          expectedOutcomes: { type: 'array', items: { type: 'string' } },
          prerequisites: { type: 'string' },
          difficulty: { type: 'string' },
          estimatedDays: { type: 'integer' },
          topics: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                topicName: { type: 'string' },
                subtopics: { type: 'array', items: { type: 'string' } },
                dayCount: { type: 'integer' },
              },
              required: ['topicName', 'subtopics', 'dayCount'],
            },
          },
        },
        required: [
          'chapterNumber',
          'chapterName',
          'description',
          'learningObjectives',
          'expectedOutcomes',
          'prerequisites',
          'difficulty',
          'estimatedDays',
          'topics',
        ],
      },
    },
    dayWisePlan: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          dayNumber: { type: 'integer' },
          chapterNumber: { type: 'integer' },
          chapterName: { type: 'string' },
          topicName: { type: 'string' },
          subtopic: { type: 'string' },
          lessonType: { type: 'string' },
          learningObjective: { type: 'string' },
        },
        required: [
          'dayNumber',
          'chapterNumber',
          'chapterName',
          'topicName',
          'subtopic',
          'lessonType',
          'learningObjective',
        ],
      },
    },
  },
  required: [
    'academicYear',
    'className',
    'subjectName',
    'board',
    'extractedSummary',
    'recommendedTotalDays',
    'chapters',
    'dayWisePlan',
  ],
};

export async function analyzeSyllabusWithAI(input: AnalyzeSyllabusInput) {
  const classGuide = getClassGuide(input.className);
  const daysList = input.classDays?.length ? input.classDays.join(' and ') : 'Saturday and Sunday';
  const timeRange = `${input.startTime || '4:00 PM'} to ${input.endTime || '6:00 PM'}`;
  const sessionHrs = input.sessionHours ?? 2;
  const totalWeeklyHrs = input.teachingHoursPerWeek || (input.classDays?.length || 2) * sessionHrs;
  const maxSessionsHint = input.targetDays ? Math.min(Math.max(input.targetDays, 1), 60) : 32;

  const systemInstruction = `You are an expert school curriculum planner designing a day-wise curriculum strictly aligned to an uploaded official syllabus.
TARGET LEVEL: ${classGuide}
WEEKLY CLASS SCHEDULE: ${daysList}, from ${timeRange} (${sessionHrs} hours per class, ${totalWeeklyHrs} hours per week).
CRITICAL RULES:
1. Treat the uploaded syllabus as the SINGLE SOURCE OF TRUTH. Do NOT invent random chapters that are not present in the syllabus.
2. Preserve chapter numbering/order faithfully (if the PDF covers multiple classes/levels, organize concisely into main chapters/modules totaling at most ${maxSessionsHint} sessions unless explicitly smaller).
3. Calculate a practical session-by-session plan where EVERY "Day" corresponds to ONE ${sessionHrs}-hour live class (${daysList}, ${timeRange})${input.targetDays ? ` (target around ${input.targetDays} total sessions)` : ` (keep dayWisePlan concise, max ${maxSessionsHint} total sessions so the JSON finishes cleanly)`}.
4. Scope each ${sessionHrs}-hour session thoughtfully so students comfortably cover the concept story, explanation, hands-on activity, and recap within ${timeRange}.
5. Keep EVERY text field crisp and concise: max 1 short sentence for descriptions/objectives/summaries, max 2–3 short bullets per chapter, max 4 short subtopics per topic.
6. Include Revision/Activity and Assessment sessions at the end of chapters where helpful.
7. Output ONLY a single valid, complete JSON object strictly matching the schema. No markdown fences or extra commentary.`;

  const promptText = `Analyze this syllabus for ${input.className} — ${input.subjectName} (Academic Year: ${input.academicYear}, File: ${input.fileName}).
Schedule: ${input.classDays?.length || 2} classes every week on ${daysList}, timing ${timeRange} (${sessionHrs} hrs each, ${totalWeeklyHrs} hrs/week).
Extract concisely:
- academicYear, className, subjectName, board (if mentioned, else "School Curriculum")
- extractedSummary (1–2 concise sentences including the weekend class pacing)
- recommendedTotalDays (total number of ${sessionHrs}-hour class sessions, matching dayWisePlan.length)
- chapters: array with chapterNumber (integer >= 1), chapterName, description (1 short sentence), learningObjectives (2–3 short bullets), expectedOutcomes (2–3 short bullets), prerequisites (brief phrase), difficulty, estimatedDays (integer >= 1), topics (topicName, subtopics (max 4 short items), dayCount (integer >= 1))
- dayWisePlan: ordered array starting Day 1 (max ${maxSessionsHint} items) with dayNumber (integer >= 1), chapterNumber (integer >= 1), chapterName, topicName, subtopic, lessonType ("concept" | "revision" | "activity" | "assessment"), learningObjective (1 short sentence).
${input.textContent ? `\nOFFICIAL SYLLABUS CONTENT:\n${input.textContent.slice(0, 45000)}` : ''}`;

  const multimodalInput = input.base64Pdf
    ? [
        {
          type: 'document' as const,
          mime_type: 'application/pdf',
          data: input.base64Pdf,
        },
        {
          type: 'text' as const,
          text: promptText,
        },
      ]
    : promptText;

  // Attempt 1: Streaming with live progress updates
  try {
    const stream = await geminiClient.interactions.create({
      model: MODEL_NAME,
      system_instruction: systemInstruction,
      input: multimodalInput,
      generation_config: { thinking_level: 'minimal' },
      stream: true,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: SYLLABUS_RESPONSE_SCHEMA,
      },
    });

    let outputText = '';
    for await (const event of stream) {
      if (event.event_type === 'error') {
        const errPayload = (event as { error?: { message?: string } }).error;
        throw new Error(errPayload?.message || 'AI stream returned an error.');
      }
      if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
        outputText += event.delta.text;
        input.onProgress?.(outputText.length);
      } else if (event.event_type === 'interaction.completed' && !outputText.trim()) {
        outputText = extractTextFromInteraction((event as { interaction?: unknown }).interaction);
      }
    }

    return parseJsonResponse<Record<string, unknown>>(outputText);
  } catch (firstErr) {
    const msg = firstErr instanceof Error ? firstErr.message : String(firstErr);
    if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
      throw firstErr;
    }
    console.warn('[AI Analyze Syllabus] Stream attempt failed, retrying non-streamed:', msg);
  }

  // Attempt 2: Non-streamed fallback with tighter compactness hint
  const retryPrompt = `${promptText}\n\nIMPORTANT: Return ONLY one complete, closed JSON object strictly matching the schema. Keep the plan super concise (max 24 dayWisePlan items and short phrases) so the JSON closes completely.`;
  const retryInput = input.base64Pdf
    ? [
        {
          type: 'document' as const,
          mime_type: 'application/pdf',
          data: input.base64Pdf,
        },
        {
          type: 'text' as const,
          text: retryPrompt,
        },
      ]
    : retryPrompt;

  const interaction = await geminiClient.interactions.create({
    model: MODEL_NAME,
    system_instruction: systemInstruction,
    input: retryInput,
    generation_config: { thinking_level: 'minimal' },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: SYLLABUS_RESPONSE_SCHEMA,
    },
  });

  const fallbackText = extractTextFromInteraction(interaction);
  return parseJsonResponse<Record<string, unknown>>(fallbackText);
}

export interface LessonGenerationParams {
  className: string;
  subjectName: string;
  syllabusContext: string;
  chapterName: string;
  dayNumber: number;
  topicName: string;
  subtopic: string;
  learningObjective?: string;
}

export async function generateFullLessonWithAI(params: LessonGenerationParams) {
  const classGuide = getClassGuide(params.className);
  const systemInstruction = `You are a master school educator designing a complete daily lesson for ${params.className}.
LEVEL GUIDE: ${classGuide}
ABSOLUTE PEDAGOGICAL RULE — STORY BEHIND EVERY TOPIC & AI TOOL:
NEVER start the lesson directly with the main topic title, AI tool name, or textbook definition!
First tell the real-world story, relatable student situation, or origin backstory behind WHY this topic or AI tool exists (for example, the problem people or students faced before it was created).
ALWAYS follow this exact sequence:
Real-world Hook -> Short Relatable Story / Backstory Behind the Topic or AI Tool -> Thinking Question -> Reveal & Connect to Concept/Tool -> Simple Definition -> Detailed Explanation -> Simpler Analogy Explanation ("Let's make it simpler") -> Key Features -> Real-life Examples (mentioning real AI tools where relevant with simple stories) -> Analogy -> Real-world Applications -> Common Misconceptions -> Key Terms -> Key Takeaways -> Recap (5-6 concise points) -> Think About It (2-3 questions).
ALSO include:
- practicalActivity: A concrete hands-on classroom/home practical lab DIRECTLY built from today's exact theory topics, key features, and real-life examples above (title, objective, durationMinutes, materials, steps referencing the exact topic/examples taught, expectedOutcome).
- quizQuestions: EXACTLY 5 multiple-choice quiz questions testing today's theory (id "Q1".."Q5", question, 4 options, correctIndex 0-3, short explanation).
Stay strictly aligned with the syllabus topic. Use vivid, culturally relatable school-age names and situations.`;

  const prompt = `Create the complete Day ${params.dayNumber} lesson (Theory + Hands-on Practical + 5-question Quiz).
Class: ${params.className}
Subject: ${params.subjectName}
Chapter: ${params.chapterName}
Topic: ${params.topicName}
Sub-topic: ${params.subtopic || params.topicName}
Learning Objective: ${params.learningObjective || `Understand ${params.topicName} clearly through real-life examples.`}
Syllabus Context: ${params.syllabusContext.slice(0, 3000)}`;

  const interaction = await geminiClient.interactions.create({
    model: MODEL_NAME,
    system_instruction: systemInstruction,
    input: prompt,
    generation_config: { thinking_level: 'low' },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          learningObjective: { type: 'string' },
          hook: { type: 'string' },
          story: { type: 'string' },
          thinkingQuestion: { type: 'string' },
          conceptIntro: { type: 'string' },
          definition: { type: 'string' },
          simplerExplanation: { type: 'string' },
          detailedExplanation: { type: 'string' },
          keyFeatures: {
            type: 'array',
            items: {
              type: 'object',
              properties: { title: { type: 'string' }, description: { type: 'string' } },
              required: ['title', 'description'],
            },
          },
          examples: {
            type: 'array',
            items: {
              type: 'object',
              properties: { title: { type: 'string' }, description: { type: 'string' } },
              required: ['title', 'description'],
            },
          },
          analogy: { type: 'string' },
          applications: { type: 'array', items: { type: 'string' } },
          misconceptions: {
            type: 'array',
            items: {
              type: 'object',
              properties: { myth: { type: 'string' }, truth: { type: 'string' } },
              required: ['myth', 'truth'],
            },
          },
          keyTerms: {
            type: 'array',
            items: {
              type: 'object',
              properties: { term: { type: 'string' }, definition: { type: 'string' } },
              required: ['term', 'definition'],
            },
          },
          takeaways: { type: 'array', items: { type: 'string' } },
          recap: { type: 'array', items: { type: 'string' } },
          thinkAboutIt: { type: 'array', items: { type: 'string' } },
          practicalActivity: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              objective: { type: 'string' },
              durationMinutes: { type: 'integer' },
              materials: { type: 'array', items: { type: 'string' } },
              steps: { type: 'array', items: { type: 'string' } },
              expectedOutcome: { type: 'string' },
            },
            required: ['title', 'objective', 'durationMinutes', 'materials', 'steps', 'expectedOutcome'],
          },
          quizQuestions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                question: { type: 'string' },
                options: { type: 'array', items: { type: 'string' } },
                correctIndex: { type: 'integer' },
                explanation: { type: 'string' },
              },
              required: ['id', 'question', 'options', 'correctIndex', 'explanation'],
            },
          },
        },
        required: [
          'title',
          'learningObjective',
          'hook',
          'story',
          'thinkingQuestion',
          'conceptIntro',
          'definition',
          'simplerExplanation',
          'detailedExplanation',
          'keyFeatures',
          'examples',
          'analogy',
          'applications',
          'misconceptions',
          'keyTerms',
          'takeaways',
          'recap',
          'thinkAboutIt',
          'practicalActivity',
          'quizQuestions',
        ],
      },
    },
  });

  return parseJsonResponse<Record<string, unknown>>(interaction.output_text);
}

export async function transformLessonWithAI(params: {
  action: 'simplify' | 'detail' | 'change_examples' | 'more_examples' | 'regenerate_section';
  className: string;
  lesson: Record<string, unknown>;
  selectedSection?: string;
  instruction?: string;
}) {
  const classGuide = getClassGuide(params.className);
  const actionMap = {
    simplify: 'Rewrite hook, story, definition, simplerExplanation, detailedExplanation, and analogy using much simpler everyday words suitable for younger learners while keeping complete accuracy.',
    detail: 'Expand detailedExplanation, keyFeatures, examples, applications, and keyTerms with richer explanations, comparisons, and depth appropriate for this class.',
    change_examples: 'Replace hook, story, analogy, examples, and applications with brand-new, fresh, memorable real-world scenarios that do NOT repeat the existing ones.',
    more_examples: 'Keep the existing theory intact and add 3–4 more age-appropriate, concrete examples and real-world applications.',
    regenerate_section: `Regenerate ONLY the section "${params.selectedSection || 'story'}"${params.instruction ? ` with instruction: ${params.instruction}` : ''}. Return only that field in the JSON object.`,
  };

  const interaction = await geminiClient.interactions.create({
    model: MODEL_NAME,
    system_instruction: `You are refining an educational lesson for ${params.className}. ${classGuide}\nTask: ${actionMap[params.action]}\nAlways maintain real-life-first pedagogy and never start directly with textbook jargon.`,
    input: JSON.stringify(params.lesson),
    generation_config: { thinking_level: 'low' },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
    },
  });

  return parseJsonResponse<Record<string, unknown>>(interaction.output_text);
}

export async function generatePptWithAI(params: {
  className: string;
  subjectName: string;
  chapterName?: string;
  chapterTopics?: string[];
  mode?: 'day' | 'chapter';
  lesson: Record<string, unknown>;
}) {
  const classGuide = getClassGuide(params.className);
  const isChapterMode = params.mode === 'chapter' || Boolean(params.chapterTopics?.length);
  const scopeLabel = isChapterMode
    ? `CHAPTER-WISE deck for "${params.chapterName || String(params.lesson.chapterName || params.lesson.title || 'Chapter')}"`
    : `LESSON deck for Day ${String(params.lesson.dayNumber || 1)}: "${String(params.lesson.title || '')}"`;

  const interaction = await geminiClient.interactions.create({
    model: MODEL_NAME,
    system_instruction: `You create rich, visually structured, classroom-ready PowerPoint decks for NATTON SkillX Junior (${scopeLabel}).
LEVEL GUIDE: ${classGuide}

CRITICAL PEDAGOGICAL & STRUCTURAL RULES:
1. Always open with the REAL-WORLD STORY / problem BEFORE revealing the textbook definition!
2. Include **detailed, clear, student-friendly definitions** (NOT vague one-word lines).
3. Include **vivid, relatable real-world examples** (with everyday AI tools or school/home stories).
4. Include **5 interactive classroom questions (Q1–Q5)** strictly based on the definitions and examples taught earlier in THIS deck. DO NOT show or hint the answers on the question slides! Tell students: "Answers will be revealed at the end of the slides."
5. Put **ALL answers (A1–A5)** ONLY on the FINAL **Answer Key** slides at the very end of the deck, matching Q1–Q5 exactly with brief friendly explanations!
6. Generate EXACTLY 16 slides with these exact \`layoutType\` values:
   - Slide 1 (\`layoutType: "cover"\`): Chapter/Topic Title, Class, Subject, NATTON SkillX Junior overview & 3-line agenda.
   - Slide 2 (\`layoutType: "story"\`): The Story Behind It — relatable everyday situation/problem (do NOT start with textbook definition!).
   - Slide 3 (\`layoutType: "definition"\`): Detailed Definition — full clear formal definition + plain-English explanation + what it means for students.
   - Slide 4 (\`layoutType: "concept"\`): How It Works — step-by-step breakdown & key features.
   - Slide 5 (\`layoutType: "example"\`): Detailed Example 1 — relatable real-life scenario clearly showing the definition in action.
   - Slide 6 (\`layoutType: "example"\`): Detailed Example 2 — second real-world example (mentioning a real AI tool or everyday tech with a tiny story!).
   - Slide 7 (\`layoutType: "question"\`): Ask the Class (Part 1) — Q1 and Q2 strictly testing Slide 3's definition and Slides 5–6's examples. NO answers on this slide!
   - Slide 8 (\`layoutType: "definition"\`): Key Terms & Deeper Definitions — 3–4 important terms from the chapter with crisp, detailed definitions.
   - Slide 9 (\`layoutType: "example"\`): More Real-World Applications & Chapter Examples — 3–4 concrete applications across daily life/school/jobs.
   - Slide 10 (\`layoutType: "concept"\`): Myths vs Facts — 3 common misconceptions busted clearly.
   - Slide 11 (\`layoutType: "question"\`): Ask the Class (Part 2) — Q3 and Q4 application/concept questions based on the chapter definitions & examples. NO answers on this slide!
   - Slide 12 (\`layoutType: "question"\`): Bonus Challenge Question — Q5 thoughtful real-world scenario question for group discussion. NO answer on this slide!
   - Slide 13 (\`layoutType: "recap"\`): Chapter Recap & Key Takeaways — 4–5 crisp memory points.
   - Slide 14 (\`layoutType: "activity"\`): Hands-on Activity & Daily Assignment — clear student challenge.
   - Slide 15 (\`layoutType: "answer_key"\`): Answer Key (Part 1: Q1 & Q2) — write "A1: ..." and "A2: ..." with clear, friendly explanations matching Slide 7 exactly!
   - Slide 16 (\`layoutType: "answer_key"\`): Answer Key (Part 2: Q3, Q4 & Q5) — write "A3: ...", "A4: ...", and "A5: ..." with clear, friendly explanations matching Slides 11–12 exactly!
7. For EVERY slide, set \`imageKey\` to the single most topic-relevant cartoon illustration from:
   - Topic visuals (prefer these whenever the slide discusses that topic!):
     - "vision" (computer vision, pixels, cameras, photos, face unlock, object detection)
     - "speech" (voice, sound waves, microphones, smart speakers, captions, language/NLP)
     - "ml_data" (machine learning, training data, datasets, sorting, labels, patterns, classification)
     - "robotics" (robots, drones, sensors, automation, motors, self-driving)
     - "genai" (generative AI, prompts, chatbots, creative art/writing/music AI)
     - "ethics" (AI safety, privacy, fairness, bias, responsible AI, deepfakes, security)
   - General classroom visuals: "story", "definition", "concept", "examples", "question", "activity".
   Pick "question" on Ask the Class slides and match every topic slide to its closest cartoon illustration.`,
    input: JSON.stringify({
      className: params.className,
      subjectName: params.subjectName,
      chapterName: params.chapterName || params.lesson.chapterName,
      chapterTopics: params.chapterTopics || [],
      mode: isChapterMode ? 'chapter' : 'day',
      lesson: params.lesson,
    }),
    generation_config: { thinking_level: 'low' },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          slides: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                slideNumber: { type: 'integer' },
                title: { type: 'string' },
                layoutType: { type: 'string' },
                bullets: { type: 'array', items: { type: 'string' } },
                visualCue: { type: 'string' },
                speakerNotes: { type: 'string' },
                takeaway: { type: 'string' },
                imageKey: {
                  type: 'string',
                  enum: [
                    'vision',
                    'speech',
                    'ml_data',
                    'robotics',
                    'genai',
                    'ethics',
                    'story',
                    'definition',
                    'concept',
                    'examples',
                    'question',
                    'activity',
                  ],
                },
              },
              required: [
                'slideNumber',
                'title',
                'layoutType',
                'bullets',
                'visualCue',
                'speakerNotes',
                'takeaway',
                'imageKey',
              ],
            },
          },
        },
        required: ['slides'],
      },
    },
  });

  return parseJsonResponse<{ slides: Array<Record<string, unknown>> }>(
    interaction.output_text
  );
}

export async function generateVideoScriptWithAI(params: {
  className: string;
  subjectName: string;
  lesson: Record<string, unknown>;
}) {
  const classGuide = getClassGuide(params.className);
  const interaction = await geminiClient.interactions.create({
    model: MODEL_NAME,
    system_instruction: `You are writing a captivating, story-first animated educational video script matching the exact daily lesson (for Class ${params.className}).
LEVEL GUIDE: ${classGuide}

CRITICAL STORY-FIRST RULE (NO EXCEPTIONS):
- NEVER jump directly into the main topic, textbook heading, or AI tool name in Scene 1 or Scene 2!
- Do NOT say "Today we are going to learn about..." or "Welcome! Today's topic is...".
- EVERY topic and EVERY AI tool introduced MUST begin with the **story behind it** — a relatable everyday character problem, curiosity moment, or simple origin story explaining WHY people needed this idea or AI tool in the first place.
- Follow this EXACT 9-scene sequence:
  1. "Story Opening" — A vivid mini-story with relatable student characters facing a real everyday challenge (still DO NOT name the main topic/definition!).
  2. "The Story Behind It" — Share the backstory or origin: why humans/inventors built this idea or AI tool to solve that exact problem.
  3. "Curiosity Question" — Pause the story and ask the viewer an intriguing question ("Wait… how could a machine possibly figure that out?").
  4. "Topic & Tool Reveal" — ONLY NOW reveal the main topic or AI tool name naturally as the answer to the story!
  5. "Simple Definition" — Explain what it means in one crisp, friendly line tied back to the story.
  6. "How It Works" — Break down how the concept or AI tool works step-by-step in simple visual scenes.
  7. "Real-World Examples & AI Tools" — Show 2–3 relatable examples (giving a tiny 1-line story hook for any AI tool mentioned!).
  8. "Practical & Quiz Challenge" — Tease the hands-on practical lab and quick quiz challenge for this day.
  9. "Story Recap & Assignment" — Return to the character from Scene 1 to close the loop and announce the daily assignment.
Keep spoken narration warm, expressive, natural, and ready for voiceover recording.`,
    input: JSON.stringify({
      className: params.className,
      subjectName: params.subjectName,
      lesson: params.lesson,
    }),
    generation_config: { thinking_level: 'low' },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          durationMinutes: { type: 'number' },
          voiceoverTone: { type: 'string' },
          scenes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                sceneNumber: { type: 'integer' },
                stage: { type: 'string' },
                durationSec: { type: 'integer' },
                visualDescription: { type: 'string' },
                narration: { type: 'string' },
                onScreenText: { type: 'string' },
              },
              required: [
                'sceneNumber',
                'stage',
                'durationSec',
                'visualDescription',
                'narration',
                'onScreenText',
              ],
            },
          },
        },
        required: ['durationMinutes', 'voiceoverTone', 'scenes'],
      },
    },
  });

  return parseJsonResponse<Record<string, unknown>>(interaction.output_text);
}

export async function generateAssignmentWithAI(params: {
  className: string;
  subjectName: string;
  lesson: Record<string, unknown>;
}) {
  const classGuide = getClassGuide(params.className);
  const interaction = await geminiClient.interactions.create({
    model: MODEL_NAME,
    system_instruction: `You design daily school assignments strictly testing ONLY today's lesson content.
LEVEL GUIDE: ${classGuide}
Produce:
- remember: EXACTLY 2 recall questions (id: "R1", "R2")
- understand: EXACTLY 2 comprehension questions (id: "U1", "U2")
- apply: EXACTLY 2 practical application questions (id: "A1", "A2")
- think: EXACTLY 1 open-ended thinking question (id: "T1")
- creativeActivity: 1 engaging home/classroom activity (title, instructions, deliverable)
- answers: matching answer key items (questionId, section, answer, explanation) for R1, R2, U1, U2, A1, A2, T1, and C1 (rubric/sample idea for the creative activity).`,
    input: JSON.stringify({
      className: params.className,
      subjectName: params.subjectName,
      lesson: params.lesson,
    }),
    generation_config: { thinking_level: 'low' },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          difficulty: { type: 'string' },
          remember: {
            type: 'array',
            items: {
              type: 'object',
              properties: { id: { type: 'string' }, prompt: { type: 'string' }, hint: { type: 'string' } },
              required: ['id', 'prompt'],
            },
          },
          understand: {
            type: 'array',
            items: {
              type: 'object',
              properties: { id: { type: 'string' }, prompt: { type: 'string' }, hint: { type: 'string' } },
              required: ['id', 'prompt'],
            },
          },
          apply: {
            type: 'array',
            items: {
              type: 'object',
              properties: { id: { type: 'string' }, prompt: { type: 'string' }, hint: { type: 'string' } },
              required: ['id', 'prompt'],
            },
          },
          think: {
            type: 'array',
            items: {
              type: 'object',
              properties: { id: { type: 'string' }, prompt: { type: 'string' }, hint: { type: 'string' } },
              required: ['id', 'prompt'],
            },
          },
          creativeActivity: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              instructions: { type: 'string' },
              deliverable: { type: 'string' },
            },
            required: ['title', 'instructions', 'deliverable'],
          },
          answers: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                questionId: { type: 'string' },
                section: { type: 'string' },
                answer: { type: 'string' },
                explanation: { type: 'string' },
              },
              required: ['questionId', 'section', 'answer'],
            },
          },
          gradingNotes: { type: 'string' },
        },
        required: [
          'difficulty',
          'remember',
          'understand',
          'apply',
          'think',
          'creativeActivity',
          'answers',
          'gradingNotes',
        ],
      },
    },
  });

  return parseJsonResponse<Record<string, unknown>>(interaction.output_text);
}

export async function runQualityCheckWithAI(params: {
  className: string;
  lesson: Record<string, unknown>;
  ppt?: Record<string, unknown> | null;
  assignment?: Record<string, unknown> | null;
}) {
  const interaction = await geminiClient.interactions.create({
    model: MODEL_NAME,
    system_instruction: `You are a senior curriculum quality reviewer checking a daily lesson for ${params.className} BEFORE publishing.
Evaluate exactly these 8 criteria:
1. Curriculum Alignment
2. Age Appropriateness
3. Technical Accuracy
4. Example Relevance
5. PPT Consistency
6. Assignment Consistency
7. Difficulty Level
8. Student-Friendly Language`,
    input: JSON.stringify(params),
    generation_config: { thinking_level: 'minimal' },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          overallReady: { type: 'boolean' },
          summary: { type: 'string' },
          checks: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                label: { type: 'string' },
                passed: { type: 'boolean' },
                note: { type: 'string' },
              },
              required: ['label', 'passed', 'note'],
            },
          },
        },
        required: ['overallReady', 'summary', 'checks'],
      },
    },
  });

  return parseJsonResponse<Record<string, unknown>>(interaction.output_text);
}

export async function generatePracticalFromTheoryWithAI(params: {
  className: string;
  subjectName: string;
  lesson: Record<string, unknown>;
}) {
  const classGuide = getClassGuide(params.className);
  const interaction = await geminiClient.interactions.create({
    model: MODEL_NAME,
    system_instruction: `You are an expert school lab instructor designing a hands-on Practical Activity directly based on the lesson's THEORY, TOPICS, and REAL-LIFE EXAMPLES.
LEVEL GUIDE: ${classGuide}
CRITICAL RULES:
1. Ground every step directly in the exact topics, definitions, and examples provided in the lesson JSON.
2. Explicitly reference at least 2 of the lesson's real-life examples inside the lab steps!
3. Keep materials safe, easy to find in a classroom or home, and instructions clear and numbered.
4. Output valid JSON matching the schema.`,
    input: JSON.stringify({
      className: params.className,
      subjectName: params.subjectName,
      topicName: params.lesson.topicName || params.lesson.title,
      subtopic: params.lesson.subtopic || '',
      definition: params.lesson.definition || '',
      detailedExplanation: params.lesson.detailedExplanation || '',
      keyFeatures: params.lesson.keyFeatures || [],
      examples: params.lesson.examples || [],
      applications: params.lesson.applications || [],
    }),
    generation_config: { thinking_level: 'low' },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          objective: { type: 'string' },
          durationMinutes: { type: 'integer' },
          materials: { type: 'array', items: { type: 'string' } },
          steps: { type: 'array', items: { type: 'string' } },
          expectedOutcome: { type: 'string' },
        },
        required: ['title', 'objective', 'durationMinutes', 'materials', 'steps', 'expectedOutcome'],
      },
    },
  });

  return parseJsonResponse<Record<string, unknown>>(interaction.output_text);
}

export async function generateWeeklyAssignmentWithAI(params: {
  className: string;
  subjectName: string;
  weekLabel: string;
  lessons: Array<Record<string, unknown>>;
}) {
  const classGuide = getClassGuide(params.className);
  const interaction = await geminiClient.interactions.create({
    model: MODEL_NAME,
    system_instruction: `You create a SINGLE Sunday Whole-Week Practice Worksheet (QUESTIONS ONLY — ABSOLUTELY NO ANSWERS!) for NATTON SkillX Junior.
LEVEL GUIDE: ${classGuide}
CRITICAL RULES:
1. Cover ALL lessons/topics/examples/practicals/quizzes provided in the week's lessons array in ONE unified document.
2. STRICTLY QUESTIONS ONLY! Do NOT include any answers, hints, solutions, answer keys, or bolded correct options anywhere in the JSON!
3. Generate balanced, fun, school-exam-style question types:
   - mcqs: EXACTLY 6 Multiple Choice Questions (id: "MCQ1".."MCQ6", question, 4 plausible options — NO indicator of which is right!).
   - fillInTheBlanks: EXACTLY 6 Fill in the Blanks sentences (id: "FIB1".."FIB6", prompt containing "________").
   - wordBank: 6 shuffled words/phrases matching the fill-in-the-blanks (do NOT keep them in question order!).
   - trueFalse: EXACTLY 5 True or False statements (id: "TF1".."TF5", statement).
   - matchFollowing: EXACTLY 5 Match the Following pairs (id: "M1".."M5", columnA, columnB — shuffle columnB so rows do NOT align directly!).
   - shortQuestions: EXACTLY 3 Short Answer Questions (id: "SQ1".."SQ3", prompt).
   - applicationQuestions: EXACTLY 2 Application / Real-Life Example Questions grounded in the week's examples & practical lab (id: "AQ1".."AQ2", prompt).
4. totalMarks should equal 30.`,
    input: JSON.stringify({
      className: params.className,
      subjectName: params.subjectName,
      weekLabel: params.weekLabel,
      lessons: params.lessons.map((l) => ({
        dayNumber: l.dayNumber,
        chapterName: l.chapterName,
        title: l.title,
        topicName: l.topicName,
        subtopic: l.subtopic,
        definition: l.definition,
        examples: l.examples,
        keyTerms: l.keyTerms,
        practicalActivity: l.practicalActivity,
        quizQuestions: Array.isArray(l.quizQuestions)
          ? l.quizQuestions.map((q) => (typeof q === 'object' && q ? (q as Record<string, unknown>).question : q))
          : [],
      })),
    }),
    generation_config: { thinking_level: 'low' },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          weekLabel: { type: 'string' },
          topicsCovered: { type: 'array', items: { type: 'string' } },
          totalMarks: { type: 'integer' },
          instructions: { type: 'string' },
          wordBank: { type: 'array', items: { type: 'string' } },
          mcqs: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                question: { type: 'string' },
                options: { type: 'array', items: { type: 'string' } },
              },
              required: ['id', 'question', 'options'],
            },
          },
          fillInTheBlanks: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                prompt: { type: 'string' },
              },
              required: ['id', 'prompt'],
            },
          },
          trueFalse: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                statement: { type: 'string' },
              },
              required: ['id', 'statement'],
            },
          },
          matchFollowing: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                columnA: { type: 'string' },
                columnB: { type: 'string' },
              },
              required: ['id', 'columnA', 'columnB'],
            },
          },
          shortQuestions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                prompt: { type: 'string' },
              },
              required: ['id', 'prompt'],
            },
          },
          applicationQuestions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                prompt: { type: 'string' },
              },
              required: ['id', 'prompt'],
            },
          },
        },
        required: [
          'title',
          'weekLabel',
          'topicsCovered',
          'totalMarks',
          'instructions',
          'wordBank',
          'mcqs',
          'fillInTheBlanks',
          'trueFalse',
          'matchFollowing',
          'shortQuestions',
          'applicationQuestions',
        ],
      },
    },
  });

  return parseJsonResponse<Record<string, unknown>>(interaction.output_text);
}
