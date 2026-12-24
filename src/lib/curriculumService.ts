import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type {
  AnswerKey,
  Assignment,
  AuditLog,
  Chapter,
  ClassLevel,
  Lesson,
  LessonVersion,
  PptContent,
  StudentProgress,
  Subject,
  Syllabus,
  Topic,
  UserProfile,
  UserRole,
  VideoContent,
} from '../types/curriculum.ts';
import { db } from './firebase.ts';
import { handleFirestoreError, OperationType } from './firestoreErrors.ts';

function cleanId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 9);
  return `${prefix}_${Date.now().toString(36)}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '_');
}

function clampStr(val: unknown, maxLen: number): string {
  return String(val ?? '').slice(0, maxLen);
}

function clampInt(val: unknown, minVal: number, maxVal: number, fallback: number): number {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(minVal, Math.min(maxVal, n));
}

function sanitizeDocId(val: unknown, maxLen = 128): string {
  const cleaned = String(val ?? '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, maxLen);
  return cleaned;
}

function clampArray<T>(val: unknown, maxLen: number): T[] {
  return Array.isArray(val) ? (val.slice(0, maxLen) as T[]) : [];
}

function deepStripUndefined<T>(val: T): T {
  if (val === undefined || val === null) return val;
  if (Array.isArray(val)) {
    return val
      .filter((item) => item !== undefined)
      .map((item) => deepStripUndefined(item)) as unknown as T;
  }
  if (typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = deepStripUndefined(v);
      }
    }
    return out as T;
  }
  return val;
}

function isFirestoreTimestampLike(val: unknown): boolean {
  return Boolean(
    val &&
      typeof val === 'object' &&
      typeof (val as { toDate?: unknown }).toDate === 'function'
  );
}

function sanitizeLessonPayload(
  data: Record<string, unknown>
): Record<string, unknown> {
  const out: Record<string, unknown> = {
    classId: sanitizeDocId(data.classId),
    subjectId: sanitizeDocId(data.subjectId),
    chapterId: sanitizeDocId(data.chapterId),
    dayNumber: clampInt(data.dayNumber, 1, 365, 1),
    title: clampStr(data.title || 'Untitled Lesson', 200) || 'Untitled Lesson',
    status: ['draft', 'generating', 'ready', 'published', 'updated'].includes(String(data.status))
      ? String(data.status)
      : 'draft',
    versionNumber: clampInt(data.versionNumber, 1, 500, 1),
  };

  const optIds: Array<[string, number]> = [
    ['syllabusId', 128],
    ['topicId', 128],
    ['updatedBy', 128],
  ];
  for (const [k, max] of optIds) {
    if (typeof data[k] === 'string' && data[k]) {
      out[k] = sanitizeDocId(data[k], max);
    }
  }

  const optStrings: Array<[string, number]> = [
    ['chapterName', 180],
    ['topicName', 200],
    ['subtopic', 240],
    ['scheduledDate', 80],
    ['learningObjective', 600],
    ['hook', 1500],
    ['story', 4000],
    ['thinkingQuestion', 800],
    ['conceptIntro', 1500],
    ['definition', 1500],
    ['simplerExplanation', 2000],
    ['detailedExplanation', 16000],
    ['analogy', 2000],
    ['updatedByName', 120],
  ];
  for (const [k, max] of optStrings) {
    if (data[k] !== undefined && data[k] !== null) {
      out[k] = clampStr(data[k], max);
    }
  }

  if (data.chapterNumber !== undefined && data.chapterNumber !== null) {
    out.chapterNumber = clampInt(data.chapterNumber, 1, 200, 1);
  }

  const optLists: Array<[string, number]> = [
    ['keyFeatures', 20],
    ['examples', 20],
    ['applications', 20],
    ['misconceptions', 15],
    ['keyTerms', 25],
    ['takeaways', 20],
    ['recap', 20],
    ['thinkAboutIt', 10],
    ['quizQuestions', 15],
  ];
  for (const [k, max] of optLists) {
    if (Array.isArray(data[k])) {
      out[k] = deepStripUndefined(clampArray(data[k], max));
    }
  }

  if (data.practicalActivity && typeof data.practicalActivity === 'object' && !Array.isArray(data.practicalActivity)) {
    out.practicalActivity = deepStripUndefined(data.practicalActivity);
  }
  if (data.qualityReport && typeof data.qualityReport === 'object' && !Array.isArray(data.qualityReport)) {
    out.qualityReport = deepStripUndefined(data.qualityReport);
  }

  for (const k of ['pptStatus', 'videoStatus', 'assignmentStatus']) {
    if (data[k] === 'pending' || data[k] === 'ready') {
      out[k] = data[k];
    }
  }

  if (!out.classId) out.classId = 'class_4';
  if (!out.subjectId) out.subjectId = 'subj_ai';
  if (!out.chapterId) out.chapterId = 'chap_1';

  return out;
}

// ------------------------------------------------------------------
// Users & Roles
// ------------------------------------------------------------------
export async function upsertUserProfile(params: {
  uid: string;
  name: string;
  email: string;
  isBootstrapSuperAdmin: boolean;
}): Promise<UserProfile> {
  const ref = doc(db, 'users', params.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data() as UserProfile;
      // If email is bootstrap admin and role isn't super_admin yet, leave as is (rules check bootstrap email)
      return data;
    }
    const profile: UserProfile = {
      uid: params.uid,
      name: params.name.slice(0, 120) || 'Learner',
      email: params.email.slice(0, 200),
      role: params.isBootstrapSuperAdmin ? 'super_admin' : 'student',
      classId: 'class_4',
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, profile);
    return profile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${params.uid}`);
  }
}

export async function updateUserProfile(uid: string, patch: { name?: string; classId?: string }) {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminUpdateUser(
  uid: string,
  patch: { name?: string; role?: UserRole; classId?: string; status?: 'active' | 'inactive' }
) {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchAllUsers(): Promise<UserProfile[]> {
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(150)));
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }
}

// ------------------------------------------------------------------
// Classes & Subjects
// ------------------------------------------------------------------
export async function fetchClasses(isStaff: boolean): Promise<ClassLevel[]> {
  try {
    const q = isStaff
      ? query(collection(db, 'classes'), limit(50))
      : query(collection(db, 'classes'), where('isActive', '==', true), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ClassLevel, 'id'>) }))
      .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'classes');
  }
}

export async function saveClassLevel(data: Omit<ClassLevel, 'id' | 'createdAt' | 'updatedAt'>, existingId?: string) {
  const id = existingId || cleanId('class');
  const ref = doc(db, 'classes', id);
  const payload: Record<string, unknown> = {
    className: clampStr(data.className || 'Class', 60) || 'Class',
    gradeNumber: clampInt(data.gradeNumber, 1, 12, 4),
    difficultyTier: clampStr(data.difficultyTier || 'Curriculum Track', 80),
    isActive: Boolean(data.isActive),
    orderIndex: clampInt(data.orderIndex, 0, 100, 0),
    updatedAt: serverTimestamp(),
  };
  if (data.ageRange !== undefined) payload.ageRange = clampStr(data.ageRange, 40);
  if (data.description !== undefined) payload.description = clampStr(data.description, 400);
  try {
    if (existingId) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `classes/${id}`);
  }
}

export async function deleteClassLevel(id: string) {
  try {
    await deleteDoc(doc(db, 'classes', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `classes/${id}`);
  }
}

export async function fetchSubjects(isStaff: boolean, classId?: string): Promise<Subject[]> {
  try {
    const constraints = [];
    if (!isStaff) constraints.push(where('isActive', '==', true));
    if (classId) constraints.push(where('classId', '==', classId));
    constraints.push(limit(150));
    const snap = await getDocs(query(collection(db, 'subjects'), ...constraints));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Subject, 'id'>) }))
      .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'subjects');
  }
}

export async function saveSubject(data: Omit<Subject, 'id' | 'createdAt' | 'updatedAt'>, existingId?: string) {
  const id = existingId || cleanId('subj');
  const ref = doc(db, 'subjects', id);
  const payload: Record<string, unknown> = {
    subjectName: clampStr(data.subjectName || 'Subject', 100) || 'Subject',
    classId: sanitizeDocId(data.classId),
    isActive: Boolean(data.isActive),
    orderIndex: clampInt(data.orderIndex, 0, 500, 0),
    updatedAt: serverTimestamp(),
  };
  if (data.code !== undefined) payload.code = clampStr(data.code, 24);
  if (data.description !== undefined) payload.description = clampStr(data.description, 400);
  try {
    if (existingId) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `subjects/${id}`);
  }
}

export async function deleteSubject(id: string) {
  try {
    await deleteDoc(doc(db, 'subjects', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `subjects/${id}`);
  }
}

// ------------------------------------------------------------------
// Syllabi, Chapters, Topics
// ------------------------------------------------------------------
export async function fetchSyllabi(): Promise<Syllabus[]> {
  try {
    const snap = await getDocs(query(collection(db, 'syllabi'), limit(80)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Syllabus, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'syllabi');
  }
}

export async function createSyllabusRecord(data: Omit<Syllabus, 'id' | 'createdAt' | 'updatedAt'>): Promise<string> {
  const id = cleanId('syl');
  const payload: Record<string, unknown> = {
    classId: sanitizeDocId(data.classId),
    subjectId: sanitizeDocId(data.subjectId),
    academicYear: clampStr(data.academicYear || '2026-27', 32),
    fileName: clampStr(data.fileName || 'syllabus', 200) || 'syllabus',
    fileType: clampStr(data.fileType || 'PDF', 32),
    uploadedBy: clampStr(data.uploadedBy, 128),
    status: ['analyzed', 'draft', 'archived'].includes(data.status) ? data.status : 'analyzed',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (data.board !== undefined) payload.board = clampStr(data.board, 80);
  if (data.extractedSummary !== undefined) payload.extractedSummary = clampStr(data.extractedSummary, 5000);
  if (data.extractedContent !== undefined) payload.extractedContent = clampStr(data.extractedContent, 60000);
  if (data.totalChapters !== undefined) payload.totalChapters = clampInt(data.totalChapters, 0, 200, 0);
  if (data.totalTopics !== undefined) payload.totalTopics = clampInt(data.totalTopics, 0, 1000, 0);
  if (data.totalDays !== undefined) payload.totalDays = clampInt(data.totalDays, 0, 365, 0);
  if (data.teachingHoursPerWeek !== undefined) {
    payload.teachingHoursPerWeek = clampInt(data.teachingHoursPerWeek, 0, 40, 4);
  }
  try {
    await setDoc(doc(db, 'syllabi', id), payload);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `syllabi/${id}`);
  }
}

export async function deleteSyllabusRecord(id: string) {
  try {
    await deleteDoc(doc(db, 'syllabi', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `syllabi/${id}`);
  }
}

export async function fetchChapters(isStaff: boolean, subjectId?: string): Promise<Chapter[]> {
  try {
    const constraints = [];
    if (!isStaff) constraints.push(where('isActive', '==', true));
    if (subjectId) constraints.push(where('subjectId', '==', subjectId));
    constraints.push(limit(200));
    const snap = await getDocs(query(collection(db, 'chapters'), ...constraints));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Chapter, 'id'>) }))
      .sort((a, b) => (a.orderIndex ?? a.chapterNumber) - (b.orderIndex ?? b.chapterNumber));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'chapters');
  }
}

export async function saveChapter(data: Omit<Chapter, 'id' | 'createdAt' | 'updatedAt'>, existingId?: string) {
  const id = existingId || cleanId('chap');
  const ref = doc(db, 'chapters', id);
  const payload: Record<string, unknown> = {
    syllabusId: sanitizeDocId(data.syllabusId),
    classId: sanitizeDocId(data.classId),
    subjectId: sanitizeDocId(data.subjectId),
    chapterNumber: clampInt(data.chapterNumber, 1, 200, 1),
    chapterName: clampStr(data.chapterName || 'Chapter', 180) || 'Chapter',
    orderIndex: clampInt(data.orderIndex, 0, 500, 0),
    isActive: Boolean(data.isActive),
    updatedAt: serverTimestamp(),
  };
  if (data.description !== undefined) payload.description = clampStr(data.description, 1000);
  if (data.learningObjectives !== undefined) payload.learningObjectives = clampArray(data.learningObjectives, 20);
  if (data.expectedOutcomes !== undefined) payload.expectedOutcomes = clampArray(data.expectedOutcomes, 20);
  if (data.prerequisites !== undefined) payload.prerequisites = clampStr(data.prerequisites, 400);
  if (data.difficulty !== undefined) payload.difficulty = clampStr(data.difficulty, 40);
  if (data.estimatedDays !== undefined) payload.estimatedDays = clampInt(data.estimatedDays, 1, 120, 1);
  try {
    if (existingId) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `chapters/${id}`);
  }
}

export async function deleteChapter(id: string) {
  try {
    await deleteDoc(doc(db, 'chapters', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `chapters/${id}`);
  }
}

export async function fetchTopics(isStaff: boolean, chapterId?: string): Promise<Topic[]> {
  try {
    const constraints = [];
    if (!isStaff) constraints.push(where('isActive', '==', true));
    if (chapterId) constraints.push(where('chapterId', '==', chapterId));
    constraints.push(limit(300));
    const snap = await getDocs(query(collection(db, 'topics'), ...constraints));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Topic, 'id'>) }))
      .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'topics');
  }
}

export async function saveTopic(data: Omit<Topic, 'id' | 'createdAt' | 'updatedAt'>, existingId?: string) {
  const id = existingId || cleanId('top');
  const ref = doc(db, 'topics', id);
  const cleanSubtopics = clampArray(data.subtopics, 25).map((s) => String(s ?? ''));
  const payload: Record<string, unknown> = {
    chapterId: sanitizeDocId(data.chapterId),
    syllabusId: sanitizeDocId(data.syllabusId),
    classId: sanitizeDocId(data.classId),
    subjectId: sanitizeDocId(data.subjectId),
    topicName: clampStr(data.topicName || 'Topic', 200) || 'Topic',
    subtopics: cleanSubtopics,
    orderIndex: clampInt(data.orderIndex, 0, 500, 0),
    isActive: Boolean(data.isActive),
    updatedAt: serverTimestamp(),
  };
  try {
    if (existingId) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `topics/${id}`);
  }
}

// ------------------------------------------------------------------
// Lessons & Versions
// ------------------------------------------------------------------
export async function fetchLessons(isStaff: boolean, filters?: { classId?: string; subjectId?: string }): Promise<Lesson[]> {
  try {
    const constraints = [];
    if (!isStaff) constraints.push(where('status', '==', 'published'));
    if (filters?.classId) constraints.push(where('classId', '==', filters.classId));
    if (filters?.subjectId) constraints.push(where('subjectId', '==', filters.subjectId));
    constraints.push(limit(250));
    const snap = await getDocs(query(collection(db, 'lessons'), ...constraints));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Lesson, 'id'>) }))
      .sort((a, b) => a.dayNumber - b.dayNumber);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'lessons');
  }
}

export async function saveLesson(
  data: Partial<Omit<Lesson, 'id' | 'createdAt' | 'updatedAt'>> & {
    classId: string;
    subjectId: string;
    chapterId: string;
    dayNumber: number;
    title: string;
    status: Lesson['status'];
    versionNumber: number;
  },
  existingId?: string,
  versionMeta?: { label: string; authorId: string; authorName: string }
): Promise<string> {
  const id = existingId || cleanId('les');
  const ref = doc(db, 'lessons', id);
  const sanitized = sanitizeLessonPayload(data as unknown as Record<string, unknown>);
  let currentPath = `lessons/${id}`;
  try {
    if (existingId) {
      try {
        await updateDoc(ref, {
          ...sanitized,
          updatedAt: serverTimestamp(),
        });
      } catch (updateErr) {
        const errCode = (updateErr as { code?: string } | null)?.code;
        if (errCode !== 'permission-denied') throw updateErr;
        // Self-heal legacy docs that may contain stray keys (e.g. `id`) or missing/invalid createdAt
        const snap = await getDoc(ref);
        if (!snap.exists()) {
          await setDoc(ref, {
            ...sanitized,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          const existingData = snap.data() as Record<string, unknown>;
          const cleanMerged = sanitizeLessonPayload({ ...existingData, ...sanitized });
          const preservedCreatedAt = isFirestoreTimestampLike(existingData.createdAt)
            ? existingData.createdAt
            : serverTimestamp();
          await setDoc(ref, {
            ...cleanMerged,
            createdAt: preservedCreatedAt,
            updatedAt: serverTimestamp(),
          });
        }
      }
    } else {
      await setDoc(ref, {
        ...sanitized,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    if (versionMeta) {
      const verId = cleanId('ver');
      currentPath = `lessons/${id}/versions/${verId}`;
      await setDoc(doc(db, 'lessons', id, 'versions', verId), {
        lessonId: id,
        versionNumber: clampInt(sanitized.versionNumber, 1, 500, 1),
        label: clampStr(versionMeta.label, 120),
        authorId: versionMeta.authorId,
        authorName: clampStr(versionMeta.authorName, 120),
        title: clampStr(sanitized.title, 200),
        definition: clampStr(sanitized.definition, 1500),
        hook: clampStr(sanitized.hook, 1500),
        story: clampStr(sanitized.story, 4000),
        detailedExplanation: clampStr(sanitized.detailedExplanation, 16000),
        createdAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, currentPath);
  }
}

export async function deleteLesson(id: string) {
  try {
    await deleteDoc(doc(db, 'lessons', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `lessons/${id}`);
  }
}

export async function fetchLessonVersions(lessonId: string): Promise<LessonVersion[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'lessons', lessonId, 'versions'), orderBy('versionNumber', 'desc'), limit(20))
    );
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LessonVersion, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `lessons/${lessonId}/versions`);
  }
}

// ------------------------------------------------------------------
// Paired Assets: PPT, Video Script, Assignment, Answer Key
// ------------------------------------------------------------------
export async function fetchPptContent(lessonId: string): Promise<PptContent | null> {
  try {
    const snap = await getDoc(doc(db, 'ppt_content', lessonId));
    return snap.exists() ? (snap.data() as PptContent) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `ppt_content/${lessonId}`);
  }
}

export async function savePptContent(data: Omit<PptContent, 'updatedAt'>) {
  const lessonId = sanitizeDocId(data.lessonId);
  try {
    await setDoc(doc(db, 'ppt_content', lessonId), {
      lessonId,
      classId: sanitizeDocId(data.classId),
      status: ['ready', 'published', 'draft'].includes(data.status) ? data.status : 'ready',
      slides: clampArray(data.slides, 24),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `ppt_content/${lessonId}`);
  }
}

export async function fetchVideoContent(lessonId: string): Promise<VideoContent | null> {
  try {
    const snap = await getDoc(doc(db, 'video_content', lessonId));
    return snap.exists() ? (snap.data() as VideoContent) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `video_content/${lessonId}`);
  }
}

export async function saveVideoContent(data: Omit<VideoContent, 'updatedAt'>) {
  const lessonId = sanitizeDocId(data.lessonId);
  const payload: Record<string, unknown> = {
    lessonId,
    classId: sanitizeDocId(data.classId),
    durationMinutes: Number.isFinite(Number(data.durationMinutes)) ? Number(data.durationMinutes) : 3,
    status: ['ready', 'published', 'draft'].includes(data.status) ? data.status : 'ready',
    scenes: clampArray(data.scenes, 24),
    updatedAt: serverTimestamp(),
  };
  if (data.voiceoverTone !== undefined) payload.voiceoverTone = clampStr(data.voiceoverTone, 120);
  try {
    await setDoc(doc(db, 'video_content', lessonId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `video_content/${lessonId}`);
  }
}

export async function fetchAssignment(lessonId: string): Promise<Assignment | null> {
  try {
    const snap = await getDoc(doc(db, 'assignments', lessonId));
    return snap.exists() ? (snap.data() as Assignment) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `assignments/${lessonId}`);
  }
}

export async function saveAssignment(data: Omit<Assignment, 'updatedAt'>) {
  const lessonId = sanitizeDocId(data.lessonId);
  try {
    await setDoc(doc(db, 'assignments', lessonId), {
      lessonId,
      classId: sanitizeDocId(data.classId),
      status: ['ready', 'published', 'draft'].includes(data.status) ? data.status : 'ready',
      difficulty: clampStr(data.difficulty || 'Moderate', 40),
      remember: clampArray(data.remember, 10),
      understand: clampArray(data.understand, 10),
      apply: clampArray(data.apply, 10),
      think: clampArray(data.think, 10),
      creativeActivity:
        data.creativeActivity && typeof data.creativeActivity === 'object' ? data.creativeActivity : {},
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `assignments/${lessonId}`);
  }
}

export async function fetchAnswerKey(lessonId: string): Promise<AnswerKey | null> {
  try {
    const snap = await getDoc(doc(db, 'answer_keys', lessonId));
    return snap.exists() ? (snap.data() as AnswerKey) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `answer_keys/${lessonId}`);
  }
}

export async function saveAnswerKey(data: Omit<AnswerKey, 'updatedAt'>) {
  const lessonId = sanitizeDocId(data.lessonId);
  const payload: Record<string, unknown> = {
    lessonId,
    answers: clampArray(data.answers, 30),
    updatedAt: serverTimestamp(),
  };
  if (data.gradingNotes !== undefined) payload.gradingNotes = clampStr(data.gradingNotes, 2000);
  try {
    await setDoc(doc(db, 'answer_keys', lessonId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `answer_keys/${lessonId}`);
  }
}

export async function publishLessonBundle(lesson: Lesson, actor: { uid: string; name: string }) {
  try {
    const lessonRef = doc(db, 'lessons', lesson.id);
    const [pptSnap, vidSnap, assignSnap] = await Promise.all([
      lesson.pptStatus === 'ready' ? getDoc(doc(db, 'ppt_content', lesson.id)) : Promise.resolve(null),
      lesson.videoStatus === 'ready' ? getDoc(doc(db, 'video_content', lesson.id)) : Promise.resolve(null),
      lesson.assignmentStatus === 'ready' ? getDoc(doc(db, 'assignments', lesson.id)) : Promise.resolve(null),
    ]);

    const batch = writeBatch(db);
    batch.update(lessonRef, {
      status: 'published',
      updatedBy: sanitizeDocId(actor.uid),
      updatedByName: clampStr(actor.name, 120),
      updatedAt: serverTimestamp(),
    });
    if (pptSnap?.exists()) {
      batch.update(doc(db, 'ppt_content', lesson.id), {
        status: 'published',
        updatedAt: serverTimestamp(),
      });
    }
    if (vidSnap?.exists()) {
      batch.update(doc(db, 'video_content', lesson.id), {
        status: 'published',
        updatedAt: serverTimestamp(),
      });
    }
    if (assignSnap?.exists()) {
      batch.update(doc(db, 'assignments', lesson.id), {
        status: 'published',
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
    } catch (batchErr) {
      const errCode = (batchErr as { code?: string } | null)?.code;
      if (errCode !== 'permission-denied') throw batchErr;
      // Self-heal legacy lesson docs with stray keys before retrying publish
      const lessonSnap = await getDoc(lessonRef);
      if (!lessonSnap.exists()) throw batchErr;
      const existingData = lessonSnap.data() as Record<string, unknown>;
      const cleanMerged = sanitizeLessonPayload({
        ...existingData,
        status: 'published',
        updatedBy: sanitizeDocId(actor.uid),
        updatedByName: clampStr(actor.name, 120),
      });
      await setDoc(lessonRef, {
        ...cleanMerged,
        createdAt: existingData.createdAt ?? serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const assetUpdates: Promise<unknown>[] = [];
      if (pptSnap?.exists()) {
        assetUpdates.push(
          updateDoc(doc(db, 'ppt_content', lesson.id), { status: 'published', updatedAt: serverTimestamp() })
        );
      }
      if (vidSnap?.exists()) {
        assetUpdates.push(
          updateDoc(doc(db, 'video_content', lesson.id), { status: 'published', updatedAt: serverTimestamp() })
        );
      }
      if (assignSnap?.exists()) {
        assetUpdates.push(
          updateDoc(doc(db, 'assignments', lesson.id), { status: 'published', updatedAt: serverTimestamp() })
        );
      }
      await Promise.all(assetUpdates);
    }
    await logAuditEvent({
      actorId: actor.uid,
      actorName: actor.name,
      action: 'lesson_published',
      targetType: 'lesson',
      targetId: lesson.id,
      summary: `Published Day ${lesson.dayNumber}: ${lesson.title}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `lessons/${lesson.id}`);
  }
}

// ------------------------------------------------------------------
// Cross-Device Student Progress
// ------------------------------------------------------------------
export async function fetchStudentProgress(studentId: string): Promise<StudentProgress[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'student_progress'), where('studentId', '==', studentId), limit(300))
    );
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StudentProgress, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'student_progress');
  }
}

export async function fetchAllStudentProgress(): Promise<StudentProgress[]> {
  try {
    const snap = await getDocs(query(collection(db, 'student_progress'), limit(500)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StudentProgress, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'student_progress');
  }
}

export async function upsertStudentProgress(params: {
  studentId: string;
  lesson: Lesson;
  existing?: StudentProgress | null;
  patch: Partial<Pick<StudentProgress, 'theoryCompleted' | 'pptViewed' | 'assignmentSubmitted' | 'bookmarked' | 'assignmentResponses' | 'score'>>;
}): Promise<void> {
  const id = `${params.studentId}_${params.lesson.id}`.replace(/[^a-zA-Z0-9_-]/g, '_');
  const ref = doc(db, 'student_progress', id);
  const nextTheory = params.patch.theoryCompleted ?? params.existing?.theoryCompleted ?? false;
  const nextPpt = params.patch.pptViewed ?? params.existing?.pptViewed ?? false;
  const nextAssign = params.patch.assignmentSubmitted ?? params.existing?.assignmentSubmitted ?? false;
  const nextBookmark = params.patch.bookmarked ?? params.existing?.bookmarked ?? false;
  const nextStatus: StudentProgress['status'] =
    nextTheory && nextAssign
      ? 'completed'
      : nextTheory || nextPpt || nextAssign
        ? 'in_progress'
        : 'not_started';

  try {
    if (params.existing) {
      await updateDoc(ref, {
        status: nextStatus,
        theoryCompleted: nextTheory,
        pptViewed: nextPpt,
        assignmentSubmitted: nextAssign,
        bookmarked: nextBookmark,
        ...(params.patch.assignmentResponses !== undefined
          ? { assignmentResponses: params.patch.assignmentResponses }
          : {}),
        ...(params.patch.score !== undefined ? { score: params.patch.score } : {}),
        ...(nextStatus === 'completed' ? { completedAt: serverTimestamp() } : {}),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        studentId: params.studentId,
        lessonId: params.lesson.id,
        classId: params.lesson.classId,
        subjectId: params.lesson.subjectId,
        chapterId: params.lesson.chapterId,
        dayNumber: params.lesson.dayNumber,
        status: nextStatus,
        theoryCompleted: nextTheory,
        pptViewed: nextPpt,
        assignmentSubmitted: nextAssign,
        bookmarked: nextBookmark,
        assignmentResponses: params.patch.assignmentResponses ?? {},
        ...(params.patch.score !== undefined ? { score: params.patch.score } : {}),
        ...(nextStatus === 'completed' ? { completedAt: serverTimestamp() } : {}),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `student_progress/${id}`);
  }
}

// ------------------------------------------------------------------
// Audit Logs
// ------------------------------------------------------------------
export async function logAuditEvent(entry: Omit<AuditLog, 'id' | 'createdAt'>) {
  const id = cleanId('log');
  try {
    await setDoc(doc(db, 'audit_logs', id), {
      actorId: entry.actorId,
      actorName: entry.actorName.slice(0, 120),
      action: entry.action.slice(0, 120),
      targetType: entry.targetType.slice(0, 60),
      targetId: entry.targetId.slice(0, 128),
      summary: entry.summary.slice(0, 400),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('Audit log skipped:', error);
  }
}

export async function fetchAuditLogs(): Promise<AuditLog[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'audit_logs'), orderBy('createdAt', 'desc'), limit(60))
    );
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLog, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'audit_logs');
  }
}
