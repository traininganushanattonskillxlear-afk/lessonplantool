import type { Lesson } from '../types/curriculum.ts';

export interface SaturdayHomeworkItem {
  id: string;
  label: string;
  detail: string;
}

export interface SundayPreReadSummary {
  lesson: Lesson;
  topicLabel: string;
  teaser: string;
  keyTerms: string[];
  prepQuestions: string[];
}

export function isSaturdayLesson(lesson: Pick<Lesson, 'dayNumber' | 'scheduledDate'>): boolean {
  const sched = String(lesson.scheduledDate || '').trim();
  if (/^sat/i.test(sched)) return true;
  if (/^sun/i.test(sched)) return false;
  return (lesson.dayNumber || 1) % 2 === 1;
}

export function isSundayLesson(lesson: Pick<Lesson, 'dayNumber' | 'scheduledDate'>): boolean {
  const sched = String(lesson.scheduledDate || '').trim();
  if (/^sun/i.test(sched)) return true;
  if (/^sat/i.test(sched)) return false;
  return (lesson.dayNumber || 1) % 2 === 0;
}

export function getLessonWeekendLabel(lesson: Pick<Lesson, 'dayNumber' | 'scheduledDate'>): 'Saturday' | 'Sunday' {
  return isSundayLesson(lesson) ? 'Sunday' : 'Saturday';
}

export function findPairedSundayLesson(lesson: Lesson, pool: Lesson[]): Lesson | null {
  const sameTrack = pool
    .filter((l) => l.classId === lesson.classId && l.subjectId === lesson.subjectId)
    .sort((a, b) => a.dayNumber - b.dayNumber);
  if (isSundayLesson(lesson)) return lesson;
  const exactNext = sameTrack.find((l) => l.dayNumber === lesson.dayNumber + 1 && isSundayLesson(l));
  if (exactNext) return exactNext;
  return sameTrack.find((l) => l.dayNumber > lesson.dayNumber && isSundayLesson(l)) || null;
}

export function findPairedSaturdayLesson(lesson: Lesson, pool: Lesson[]): Lesson | null {
  const sameTrack = pool
    .filter((l) => l.classId === lesson.classId && l.subjectId === lesson.subjectId)
    .sort((a, b) => a.dayNumber - b.dayNumber);
  if (isSaturdayLesson(lesson)) return lesson;
  const exactPrev = sameTrack.find((l) => l.dayNumber === lesson.dayNumber - 1 && isSaturdayLesson(l));
  if (exactPrev) return exactPrev;
  const earlier = sameTrack.filter((l) => l.dayNumber < lesson.dayNumber && isSaturdayLesson(l));
  return earlier[earlier.length - 1] || null;
}

export function buildSaturdayHomework(lesson: Lesson): SaturdayHomeworkItem[] {
  const topic = lesson.topicName || lesson.title || "today's topic";
  const firstExample = lesson.examples?.[0]?.title;
  const terms = (lesson.keyTerms || []).slice(0, 2).map((t) => t.term).filter(Boolean);
  const items: SaturdayHomeworkItem[] = [
    {
      id: 'hw-revise',
      label: 'Revise what we learned',
      detail: lesson.definition
        ? `Re-read the main definition of "${topic}" and write it once in your own simple words.`
        : `Review today's notes on "${topic}" and highlight 2 important points in your notebook.`,
    },
    {
      id: 'hw-examples',
      label: 'Spot 2 real-life examples',
      detail: firstExample
        ? `Besides "${firstExample}", write down 2 real-life examples of "${topic}" you see at home or school.`
        : `Look around at home or school and write 2 real-life examples connected to "${topic}".`,
    },
  ];

  if (terms.length > 0) {
    items.push({
      id: 'hw-terms',
      label: 'Practice key words',
      detail: `Use these key terms in one short sentence each: ${terms.join(', ')}.`,
    });
  }

  if (lesson.practicalActivity?.title) {
    items.push({
      id: 'hw-lab',
      label: 'Practical reflection',
      detail: `Finish or sketch 3 lines about what you discovered in "${lesson.practicalActivity.title}".`,
    });
  } else {
    items.push({
      id: 'hw-quiz',
      label: 'Try the quick quiz',
      detail: lesson.quizQuestions?.length
        ? `Complete the ${lesson.quizQuestions.length}-question quiz to check your understanding before Sunday's class.`
        : `Think of 1 question about "${topic}" to ask in Sunday's class.`,
    });
  }

  return items;
}

export function buildSundayPreRead(sundayLesson: Lesson): SundayPreReadSummary {
  const topicLabel = sundayLesson.topicName || sundayLesson.title || "Sunday's topic";
  const teaser =
    sundayLesson.hook ||
    sundayLesson.learningObjective ||
    sundayLesson.story?.slice(0, 170) ||
    `Skim the story and key idea for "${topicLabel}" so you feel confident when we start class on Sunday at 4:00 PM.`;

  const keyTerms = (sundayLesson.keyTerms || [])
    .slice(0, 4)
    .map((t) => t.term)
    .filter(Boolean);

  const prepQuestions: string[] = [];
  if (sundayLesson.thinkingQuestion) {
    prepQuestions.push(sundayLesson.thinkingQuestion);
  }
  if (sundayLesson.thinkAboutIt?.length) {
    for (const q of sundayLesson.thinkAboutIt) {
      if (prepQuestions.length >= 3) break;
      if (q && !prepQuestions.includes(q)) prepQuestions.push(q);
    }
  }
  if (prepQuestions.length < 2) {
    prepQuestions.push(`Where might you have seen "${topicLabel}" in everyday life before?`);
  }
  if (prepQuestions.length < 2) {
    prepQuestions.push(`Bring one curious question about "${topicLabel}" to share during Sunday's session.`);
  }

  return {
    lesson: sundayLesson,
    topicLabel,
    teaser,
    keyTerms,
    prepQuestions,
  };
}
