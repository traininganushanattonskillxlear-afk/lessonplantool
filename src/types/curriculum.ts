export type UserRole = 'super_admin' | 'admin' | 'teacher' | 'student';

export type LessonStatus = 'draft' | 'generating' | 'ready' | 'published' | 'updated';

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  classId?: string;
  status: 'active' | 'inactive';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ClassLevel {
  id: string;
  className: string;
  gradeNumber: number;
  difficultyTier: string;
  ageRange?: string;
  description?: string;
  isActive: boolean;
  orderIndex: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Subject {
  id: string;
  subjectName: string;
  classId: string;
  code?: string;
  description?: string;
  isActive: boolean;
  orderIndex: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Syllabus {
  id: string;
  classId: string;
  subjectId: string;
  academicYear: string;
  board?: string;
  fileName: string;
  fileType: string;
  extractedSummary?: string;
  extractedContent?: string;
  totalChapters?: number;
  totalTopics?: number;
  totalDays?: number;
  teachingHoursPerWeek?: number;
  uploadedBy: string;
  status: 'analyzed' | 'draft' | 'archived';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Chapter {
  id: string;
  syllabusId: string;
  classId: string;
  subjectId: string;
  chapterNumber: number;
  chapterName: string;
  description?: string;
  learningObjectives?: string[];
  expectedOutcomes?: string[];
  prerequisites?: string;
  difficulty?: string;
  estimatedDays?: number;
  orderIndex: number;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Topic {
  id: string;
  chapterId: string;
  syllabusId: string;
  classId: string;
  subjectId: string;
  topicName: string;
  subtopics: string[];
  orderIndex: number;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface KeyFeature {
  title: string;
  description: string;
}

export interface LessonExample {
  title: string;
  description: string;
}

export interface Misconception {
  myth: string;
  truth: string;
}

export interface KeyTerm {
  term: string;
  definition: string;
}

export interface QualityCheckItem {
  label: string;
  passed: boolean;
  note: string;
}

export interface QualityReport {
  overallReady: boolean;
  summary: string;
  checks: QualityCheckItem[];
  checkedAt?: string;
}

export interface PracticalActivity {
  title: string;
  objective: string;
  durationMinutes: number;
  materials: string[];
  steps: string[];
  expectedOutcome: string;
}

export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface Lesson {
  id: string;
  syllabusId?: string;
  classId: string;
  subjectId: string;
  chapterId: string;
  chapterName?: string;
  chapterNumber?: number;
  topicId?: string;
  topicName?: string;
  subtopic?: string;
  dayNumber: number;
  scheduledDate?: string;
  title: string;
  learningObjective?: string;
  hook?: string;
  story?: string;
  thinkingQuestion?: string;
  conceptIntro?: string;
  definition?: string;
  simplerExplanation?: string;
  detailedExplanation?: string;
  keyFeatures?: KeyFeature[];
  examples?: LessonExample[];
  analogy?: string;
  applications?: string[];
  misconceptions?: Misconception[];
  keyTerms?: KeyTerm[];
  takeaways?: string[];
  recap?: string[];
  thinkAboutIt?: string[];
  practicalActivity?: PracticalActivity;
  quizQuestions?: QuizQuestion[];
  status: LessonStatus;
  pptStatus?: 'pending' | 'ready';
  videoStatus?: 'pending' | 'ready';
  assignmentStatus?: 'pending' | 'ready';
  versionNumber: number;
  updatedBy?: string;
  updatedByName?: string;
  qualityReport?: QualityReport;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LessonVersion {
  id: string;
  lessonId: string;
  versionNumber: number;
  label: string;
  authorId: string;
  authorName?: string;
  title?: string;
  definition?: string;
  hook?: string;
  story?: string;
  detailedExplanation?: string;
  createdAt?: unknown;
}

export interface PptSlide {
  slideNumber: number;
  title: string;
  layoutType: string;
  bullets: string[];
  visualCue: string;
  speakerNotes: string;
  takeaway: string;
  imageKey?:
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
  imageCaption?: string;
  imageUrl?: string;
}

export interface PptContent {
  lessonId: string;
  classId: string;
  status: 'ready' | 'published' | 'draft';
  slides: PptSlide[];
  updatedAt?: unknown;
}

export interface VideoScene {
  sceneNumber: number;
  stage: string;
  durationSec: number;
  visualDescription: string;
  narration: string;
  onScreenText: string;
}

export interface VideoContent {
  lessonId: string;
  classId: string;
  durationMinutes: number;
  voiceoverTone?: string;
  status: 'ready' | 'published' | 'draft';
  scenes: VideoScene[];
  updatedAt?: unknown;
}

export interface AssignmentQuestion {
  id: string;
  prompt: string;
  hint?: string;
}

export interface CreativeActivity {
  title: string;
  instructions: string;
  deliverable: string;
}

export interface Assignment {
  lessonId: string;
  classId: string;
  status: 'ready' | 'published' | 'draft';
  difficulty: string;
  remember: AssignmentQuestion[];
  understand: AssignmentQuestion[];
  apply: AssignmentQuestion[];
  think: AssignmentQuestion[];
  creativeActivity: CreativeActivity;
  updatedAt?: unknown;
}

export interface AnswerKeyItem {
  questionId: string;
  section: string;
  answer: string;
  explanation?: string;
}

export interface AnswerKey {
  lessonId: string;
  answers: AnswerKeyItem[];
  gradingNotes?: string;
  updatedAt?: unknown;
}

export interface WeeklyWorksheet {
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

export interface StudentProgress {
  id: string;
  studentId: string;
  lessonId: string;
  classId: string;
  subjectId: string;
  chapterId?: string;
  dayNumber?: number;
  status: 'not_started' | 'in_progress' | 'completed';
  theoryCompleted: boolean;
  pptViewed: boolean;
  assignmentSubmitted: boolean;
  bookmarked: boolean;
  assignmentResponses?: Record<string, string>;
  score?: number;
  completedAt?: unknown;
  updatedAt?: unknown;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorName: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  createdAt?: unknown;
}

export interface SyllabusAnalysisResult {
  academicYear: string;
  className: string;
  subjectName: string;
  board: string;
  extractedSummary: string;
  recommendedTotalDays: number;
  chapters: Array<{
    chapterNumber: number;
    chapterName: string;
    description: string;
    learningObjectives: string[];
    expectedOutcomes: string[];
    prerequisites: string;
    difficulty: string;
    estimatedDays: number;
    topics: Array<{
      topicName: string;
      subtopics: string[];
      dayCount: number;
    }>;
  }>;
  dayWisePlan: Array<{
    dayNumber: number;
    chapterNumber: number;
    chapterName: string;
    topicName: string;
    subtopic: string;
    lessonType: 'concept' | 'revision' | 'activity' | 'assessment';
    learningObjective: string;
    scheduledDate?: string;
    sessionDay?: string;
    sessionTime?: string;
    durationHours?: number;
  }>;
}
