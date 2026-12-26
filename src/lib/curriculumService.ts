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
  WeeklyWorksheet,
} from '../types/curriculum.ts';
import { auth, db } from './firebase.ts';
import { handleFirestoreError, OperationType } from './firestoreErrors.ts';

function cleanId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 9);
  return `${prefix}_${Date.now().toString(36)}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '_');
}

function clampStr(val: unknown, maxLen: number): string {
  const str = String(val ?? '');
  if (str.length <= maxLen && str.length * 3 <= maxLen) return str;
  const sliced = str.slice(0, maxLen);
  if (typeof TextEncoder === 'undefined') return sliced;
  const enc = new TextEncoder();
  if (enc.encode(sliced).length <= maxLen) return sliced;
  let bytes = 0;
  let out = '';
  for (const ch of sliced) {
    const chBytes = enc.encode(ch).length;
    if (bytes + chBytes > maxLen) break;
    out += ch;
    bytes += chBytes;
  }
  return out;
}

function estimateJsonBytes(val: unknown): number {
  try {
    const s = JSON.stringify(val);
    return typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(s).length : s.length;
  } catch {
    return -1;
  }
}

function describeLessonPayload(payload: Record<string, unknown>) {
  const stringLengths: Record<string, number> = {};
  const listLengths: Record<string, number> = {};
  for (const [k, v] of Object.entries(payload)) {
    if (typeof v === 'string') stringLengths[k] = v.length;
    else if (Array.isArray(v)) listLengths[k] = v.length;
  }
  return {
    keys: Object.keys(payload),
    stringLengths,
    listLengths,
    approxBytes: estimateJsonBytes(payload),
    hasPracticalMap: Boolean(
      payload.practicalActivity &&
        typeof payload.practicalActivity === 'object' &&
        !Array.isArray(payload.practicalActivity)
    ),
    hasQualityMap: Boolean(
      payload.qualityReport &&
        typeof payload.qualityReport === 'object' &&
        !Array.isArray(payload.qualityReport)
    ),
    classId: payload.classId,
    subjectId: payload.subjectId,
    chapterId: payload.chapterId,
    status: payload.status,
    dayNumber: payload.dayNumber,
    versionNumber: payload.versionNumber,
  };
}

const LESSON_ALLOWED_KEYS = new Set([
  'syllabusId', 'classId', 'subjectId', 'chapterId', 'chapterName', 'chapterNumber',
  'topicId', 'topicName', 'subtopic', 'dayNumber', 'scheduledDate', 'title',
  'learningObjective', 'hook', 'story', 'thinkingQuestion', 'conceptIntro',
  'definition', 'simplerExplanation', 'detailedExplanation', 'keyFeatures',
  'examples', 'analogy', 'applications', 'misconceptions', 'keyTerms',
  'takeaways', 'recap', 'thinkAboutIt', 'practicalActivity', 'quizQuestions',
  'status', 'pptStatus', 'videoStatus',
  'assignmentStatus', 'versionNumber', 'updatedBy', 'updatedByName',
  'qualityReport', 'createdAt', 'updatedAt',
]);

const LESSON_REQUIRED_KEYS = [
  'classId', 'subjectId', 'chapterId', 'dayNumber', 'title', 'status', 'versionNumber',
];

const ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

function validateLessonPayloadForRules(payload: Record<string, unknown>, docId: string): string[] {
  const issues: string[] = [];
  if (!ID_PATTERN.test(docId)) issues.push(`invalidDocId:${docId.length}`);
  for (const k of LESSON_REQUIRED_KEYS) {
    if (!(k in payload)) issues.push(`missingRequired:${k}`);
  }
  for (const k of Object.keys(payload)) {
    if (!LESSON_ALLOWED_KEYS.has(k)) issues.push(`unexpectedKey:${k}`);
  }
  for (const k of ['classId', 'subjectId', 'chapterId']) {
    if (typeof payload[k] !== 'string' || !ID_PATTERN.test(String(payload[k]))) {
      issues.push(`invalidIdField:${k}`);
    }
  }
  if (typeof payload.dayNumber !== 'number' || !Number.isInteger(payload.dayNumber) || payload.dayNumber < 1 || payload.dayNumber > 1000) {
    issues.push(`invalidInt:dayNumber`);
  }
  if (typeof payload.versionNumber !== 'number' || !Number.isInteger(payload.versionNumber) || payload.versionNumber < 1 || payload.versionNumber > 10000) {
    issues.push(`invalidInt:versionNumber`);
  }
  if (typeof payload.title !== 'string' || payload.title.length < 1 || payload.title.length > 300) {
    issues.push(`invalidTitle:${String(payload.title ?? '').length}`);
  }
  if (!['draft', 'generating', 'ready', 'published', 'updated'].includes(String(payload.status))) {
    issues.push(`invalidStatus:${String(payload.status)}`);
  }
  const maxStrs: Array<[string, number]> = [
    ['syllabusId', 128], ['chapterName', 240], ['topicId', 128], ['topicName', 280],
    ['subtopic', 320], ['scheduledDate', 120], ['learningObjective', 1200],
    ['hook', 3000], ['story', 8000], ['thinkingQuestion', 1500],
    ['conceptIntro', 3000], ['definition', 3000], ['simplerExplanation', 4000],
    ['detailedExplanation', 32000], ['analogy', 4000], ['updatedBy', 128], ['updatedByName', 160],
  ];
  for (const [k, max] of maxStrs) {
    if (k in payload && (typeof payload[k] !== 'string' || String(payload[k]).length > max)) {
      issues.push(`invalidStr:${k}`);
    }
  }
  const maxLists: Array<[string, number]> = [
    ['keyFeatures', 25], ['examples', 25], ['applications', 25], ['misconceptions', 20],
    ['keyTerms', 30], ['takeaways', 25], ['recap', 25], ['thinkAboutIt', 15], ['quizQuestions', 20],
  ];
  for (const [k, max] of maxLists) {
    if (k in payload && (!Array.isArray(payload[k]) || (payload[k] as unknown[]).length > max)) {
      issues.push(`invalidList:${k}`);
    }
  }
  if ('chapterNumber' in payload && (typeof payload.chapterNumber !== 'number' || !Number.isInteger(payload.chapterNumber) || payload.chapterNumber < 1 || payload.chapterNumber > 500)) {
    issues.push(`invalidInt:chapterNumber`);
  }
  for (const k of ['pptStatus', 'videoStatus', 'assignmentStatus']) {
    if (k in payload && payload[k] !== 'pending' && payload[k] !== 'ready') {
      issues.push(`invalidFlag:${k}:${String(payload[k])}`);
    }
  }
  for (const k of ['practicalActivity', 'qualityReport']) {
    if (k in payload && (!payload[k] || typeof payload[k] !== 'object' || Array.isArray(payload[k]))) {
      issues.push(`invalidMap:${k}`);
    }
  }
  const approxBytes = estimateJsonBytes(payload);
  if (approxBytes > 950000) issues.push(`payloadTooLarge:${approxBytes}`);
  return issues;
}

function toPlainJson<T>(val: T): T {
  try {
    return JSON.parse(JSON.stringify(val)) as T;
  } catch {
    return val;
  }
}

async function refreshAuthTokenClaims(): Promise<{
  tokenEmailVerified: boolean;
  tokenHasEmail: boolean;
  emailLowerMatchesBootstrap: boolean;
}> {
  const user = auth.currentUser;
  if (!user) {
    return { tokenEmailVerified: false, tokenHasEmail: false, emailLowerMatchesBootstrap: false };
  }
  await user.reload().catch(() => undefined);
  await user.getIdToken(true).catch(() => undefined);
  const tokenResult = await user.getIdTokenResult().catch(() => null);
  const claims = tokenResult?.claims ?? {};
  const email = typeof claims.email === 'string' ? claims.email.toLowerCase() : '';
  return {
    tokenEmailVerified: claims.email_verified === true,
    tokenHasEmail: email.length > 0,
    emailLowerMatchesBootstrap:
      email === 'traininganushanattonskillxlear@gmail.com' || email === 'juniornattonskillx@gmail.com',
  };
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

function isFirestoreTimestampLike(val: unknown): boolean {
  return Boolean(
    val &&
      typeof val === 'object' &&
      typeof (val as { toDate?: unknown }).toDate === 'function'
  );
}

function deepStripUndefined<T>(val: T): T {
  if (val === undefined || val === null) return val;
  if (typeof val === 'number') {
    return (Number.isFinite(val) ? val : 0) as unknown as T;
  }
  if (val instanceof Date || isFirestoreTimestampLike(val)) {
    return val;
  }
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

function sanitizeLessonPayload(
  data: Record<string, unknown>
): Record<string, unknown> {
  const out: Record<string, unknown> = {
    classId: sanitizeDocId(data.classId),
    subjectId: sanitizeDocId(data.subjectId),
    chapterId: sanitizeDocId(data.chapterId),
    dayNumber: clampInt(data.dayNumber, 1, 1000, 1),
    title: clampStr(data.title || 'Untitled Lesson', 300) || 'Untitled Lesson',
    status: ['draft', 'generating', 'ready', 'published', 'updated'].includes(String(data.status))
      ? String(data.status)
      : 'draft',
    versionNumber: clampInt(data.versionNumber, 1, 10000, 1),
  };

  const optIds: Array<[string, number]> = [
    ['syllabusId', 128],
    ['topicId', 128],
    ['updatedBy', 128],
  ];
  for (const [k, max] of optIds) {
    if (typeof data[k] === 'string' && data[k]) {
      const cleaned = sanitizeDocId(data[k], max);
      if (cleaned) out[k] = cleaned;
    }
  }

  const optStrings: Array<[string, number]> = [
    ['chapterName', 240],
    ['topicName', 280],
    ['subtopic', 320],
    ['scheduledDate', 120],
    ['learningObjective', 1200],
    ['hook', 3000],
    ['story', 8000],
    ['thinkingQuestion', 1500],
    ['conceptIntro', 3000],
    ['definition', 3000],
    ['simplerExplanation', 4000],
    ['detailedExplanation', 32000],
    ['analogy', 4000],
    ['updatedByName', 160],
  ];
  for (const [k, max] of optStrings) {
    if (data[k] !== undefined && data[k] !== null) {
      out[k] = clampStr(data[k], max);
    }
  }

  if (data.chapterNumber !== undefined && data.chapterNumber !== null) {
    out.chapterNumber = clampInt(data.chapterNumber, 1, 500, 1);
  }

  const optLists: Array<[string, number]> = [
    ['keyFeatures', 25],
    ['examples', 25],
    ['applications', 25],
    ['misconceptions', 20],
    ['keyTerms', 30],
    ['takeaways', 25],
    ['recap', 25],
    ['thinkAboutIt', 15],
    ['quizQuestions', 20],
  ];
  for (const [k, max] of optLists) {
    if (Array.isArray(data[k])) {
      out[k] = toPlainJson(deepStripUndefined(clampArray(data[k], max)));
    }
  }

  if (data.practicalActivity && typeof data.practicalActivity === 'object' && !Array.isArray(data.practicalActivity)) {
    out.practicalActivity = toPlainJson(deepStripUndefined(data.practicalActivity));
  }
  if (data.qualityReport && typeof data.qualityReport === 'object' && !Array.isArray(data.qualityReport)) {
    out.qualityReport = toPlainJson(deepStripUndefined(data.qualityReport));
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

function sanitizePptPayload(lessonId: string, data: Record<string, unknown>) {
  const cleanLessonId = sanitizeDocId(lessonId) || sanitizeDocId(data.lessonId);
  const rawSlides = clampArray(data.slides, 24)
    .map((item) => (item && typeof item === 'object' && !Array.isArray(item) ? deepStripUndefined(item) : null))
    .filter((item): item is Record<string, unknown> => Boolean(item));
  return {
    lessonId: cleanLessonId,
    classId: sanitizeDocId(data.classId) || 'class_4',
    status: ['ready', 'published', 'draft'].includes(String(data.status))
      ? (String(data.status) as PptContent['status'])
      : 'ready',
    slides: rawSlides,
  };
}

function sanitizeVideoPayload(lessonId: string, data: Record<string, unknown>) {
  const cleanLessonId = sanitizeDocId(lessonId) || sanitizeDocId(data.lessonId);
  const rawScenes = clampArray(data.scenes, 24)
    .map((item) => (item && typeof item === 'object' && !Array.isArray(item) ? deepStripUndefined(item) : null))
    .filter((item): item is Record<string, unknown> => Boolean(item));
  const out: Record<string, unknown> = {
    lessonId: cleanLessonId,
    classId: sanitizeDocId(data.classId) || 'class_4',
    durationMinutes: Number.isFinite(Number(data.durationMinutes)) ? Number(data.durationMinutes) : 3,
    status: ['ready', 'published', 'draft'].includes(String(data.status))
      ? String(data.status)
      : 'ready',
    scenes: rawScenes,
  };
  if (data.voiceoverTone !== undefined && data.voiceoverTone !== null) {
    out.voiceoverTone = clampStr(data.voiceoverTone, 120);
  }
  return out;
}

function sanitizeAssignmentPayload(lessonId: string, data: Record<string, unknown>) {
  const cleanLessonId = sanitizeDocId(lessonId) || sanitizeDocId(data.lessonId);
  return {
    lessonId: cleanLessonId,
    classId: sanitizeDocId(data.classId) || 'class_4',
    status: ['ready', 'published', 'draft'].includes(String(data.status))
      ? String(data.status)
      : 'ready',
    difficulty: clampStr(data.difficulty || 'Moderate', 40),
    remember: deepStripUndefined(clampArray(data.remember, 10)),
    understand: deepStripUndefined(clampArray(data.understand, 10)),
    apply: deepStripUndefined(clampArray(data.apply, 10)),
    think: deepStripUndefined(clampArray(data.think, 10)),
    creativeActivity:
      data.creativeActivity && typeof data.creativeActivity === 'object' && !Array.isArray(data.creativeActivity)
        ? deepStripUndefined(data.creativeActivity)
        : {},
  };
}

function sanitizeAnswerKeyPayload(lessonId: string, data: Record<string, unknown>) {
  const cleanLessonId = sanitizeDocId(lessonId) || sanitizeDocId(data.lessonId);
  const out: Record<string, unknown> = {
    lessonId: cleanLessonId,
    answers: deepStripUndefined(clampArray(data.answers, 30)),
  };
  if (data.gradingNotes !== undefined && data.gradingNotes !== null) {
    out.gradingNotes = clampStr(data.gradingNotes, 2000);
  }
  return out;
}

function sanitizeWeeklyWorksheetPayload(
  lessonId: string,
  classId: string,
  status: 'ready' | 'published' | 'draft',
  data: Record<string, unknown>
) {
  const cleanLessonId = sanitizeDocId(lessonId) || sanitizeDocId(data.lessonId);
  const out: Record<string, unknown> = {
    lessonId: cleanLessonId,
    classId: sanitizeDocId(classId || data.classId) || 'class_4',
    status: ['ready', 'published', 'draft'].includes(status) ? status : 'ready',
    title: clampStr(data.title || 'Sunday Weekly Worksheet', 240) || 'Sunday Weekly Worksheet',
    weekLabel: clampStr(data.weekLabel || 'Weekly Assignment', 160),
    totalMarks: clampInt(data.totalMarks, 0, 500, 20),
    mcqs: deepStripUndefined(clampArray(data.mcqs, 30)),
    fillInTheBlanks: deepStripUndefined(clampArray(data.fillInTheBlanks, 30)),
    trueFalse: deepStripUndefined(clampArray(data.trueFalse, 30)),
    matchFollowing: deepStripUndefined(clampArray(data.matchFollowing, 20)),
    shortQuestions: deepStripUndefined(clampArray(data.shortQuestions, 20)),
    applicationQuestions: deepStripUndefined(clampArray(data.applicationQuestions, 20)),
  };
  if (Array.isArray(data.topicsCovered)) {
    out.topicsCovered = clampArray(data.topicsCovered, 20).map((t) => clampStr(t, 160));
  }
  if (data.instructions !== undefined && data.instructions !== null) {
    out.instructions = clampStr(data.instructions, 1200);
  }
  if (Array.isArray(data.wordBank)) {
    out.wordBank = clampArray(data.wordBank, 40).map((w) => clampStr(w, 80));
  }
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
      if (params.isBootstrapSuperAdmin && data.role !== 'super_admin') {
        try {
          await updateDoc(ref, {
            role: 'super_admin',
            updatedAt: serverTimestamp(),
          });
          return { ...data, role: 'super_admin' };
        } catch {
          return { ...data, role: 'super_admin' };
        }
      }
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
  const id = sanitizeDocId(existingId || cleanId('les')) || cleanId('les');
  const ref = doc(db, 'lessons', id);
  const sanitized = sanitizeLessonPayload(data as unknown as Record<string, unknown>);
  const currentPath = `lessons/${id}`;
  let step = existingId ? 'updateDoc' : 'create_setDoc';
  let diagPayload: Record<string, unknown> = sanitized;
  let tokenDiag: Awaited<ReturnType<typeof refreshAuthTokenClaims>> | null = null;
  let docExists: boolean | null = null;
  try {
    if (existingId) {
      try {
        await updateDoc(ref, {
          ...sanitized,
          updatedAt: serverTimestamp(),
        });
      } catch (updateErr) {
        const errCode = (updateErr as { code?: string } | null)?.code;
        if (errCode !== 'permission-denied' && errCode !== 'not-found') throw updateErr;
        // Refresh JWT token first in case the cached session claim was stale
        if (errCode === 'permission-denied') {
          tokenDiag = await refreshAuthTokenClaims();
        }
        // Self-heal missing or legacy lesson docs that may hold stray keys or invalid createdAt
        console.warn('[saveLesson] Falling back to self-heal setDoc', {
          lessonId: id,
          errCode,
          tokenDiag,
          patch: describeLessonPayload(sanitized),
        });
        step = 'self_heal_getDoc';
        const snap = await getDoc(ref);
        docExists = snap.exists();
        if (!snap.exists()) {
          step = 'self_heal_create_setDoc';
          await setDoc(ref, {
            ...sanitized,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          const existingData = snap.data() as Record<string, unknown>;
          const cleanMerged = sanitizeLessonPayload({ ...existingData, ...sanitized });
          diagPayload = cleanMerged;
          const hadTimestamp = isFirestoreTimestampLike(existingData.createdAt);
          const preservedCreatedAt = hadTimestamp ? existingData.createdAt : serverTimestamp();
          step = 'self_heal_merge_setDoc';
          try {
            await setDoc(ref, {
              ...cleanMerged,
              createdAt: preservedCreatedAt,
              updatedAt: serverTimestamp(),
            });
          } catch (healErr) {
            const healCode = (healErr as { code?: string } | null)?.code;
            if (healCode !== 'permission-denied' || !hadTimestamp) throw healErr;
            // Final self-heal 1: refresh createdAt to serverTimestamp if legacy timestamp failed equality
            console.warn('[saveLesson] Retrying self-heal setDoc with fresh createdAt', {
              lessonId: id,
              healCode,
              tokenDiag,
            });
            step = 'self_heal_fresh_createdAt_setDoc';
            try {
              await setDoc(ref, {
                ...cleanMerged,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            } catch (freshErr) {
              const freshCode = (freshErr as { code?: string } | null)?.code;
              if (freshCode !== 'permission-denied') throw freshErr;
              // Final self-heal 2: write only the sanitized incoming payload without any legacy fields
              step = 'self_heal_sanitized_only_setDoc';
              diagPayload = sanitized;
              await setDoc(ref, {
                ...sanitized,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }
          }
        }
      }
    } else {
      try {
        await setDoc(ref, {
          ...sanitized,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (createErr) {
        const errCode = (createErr as { code?: string } | null)?.code;
        if (errCode !== 'permission-denied') throw createErr;
        tokenDiag = await refreshAuthTokenClaims();
        step = 'create_retry_after_token_refresh';
        await setDoc(ref, {
          ...sanitized,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }
    if (versionMeta) {
      try {
        const verId = cleanId('ver');
        await setDoc(doc(db, 'lessons', id, 'versions', verId), {
          lessonId: id,
          versionNumber: clampInt(sanitized.versionNumber, 1, 10000, 1),
          label: clampStr(versionMeta.label, 160),
          authorId: sanitizeDocId(versionMeta.authorId),
          authorName: clampStr(versionMeta.authorName, 160),
          title: clampStr(sanitized.title, 300),
          definition: clampStr(sanitized.definition, 3000),
          hook: clampStr(sanitized.hook, 3000),
          story: clampStr(sanitized.story, 8000),
          detailedExplanation: clampStr(sanitized.detailedExplanation, 32000),
          createdAt: serverTimestamp(),
        });
      } catch (verErr) {
        console.warn('[saveLesson] Version snapshot skipped:', verErr);
      }
    }
    return id;
  } catch (error) {
    if (!tokenDiag) {
      tokenDiag = await refreshAuthTokenClaims().catch(() => null);
    }
    let userDocRole: string | null = null;
    if (auth.currentUser) {
      try {
        const uSnap = await getDoc(doc(db, 'users', auth.currentUser.uid));
        userDocRole = uSnap.exists() ? String((uSnap.data() as { role?: unknown }).role ?? 'missing') : 'doc_missing';
      } catch {
        userDocRole = 'read_error';
      }
    }
    const ruleFailures = validateLessonPayloadForRules(diagPayload, id);
    console.warn('[saveLesson] Write failed', {
      lessonId: id,
      step,
      docExists,
      tokenDiag,
      userDocRole,
      ruleFailures,
      code: (error as { code?: string } | null)?.code,
      message: error instanceof Error ? error.message : String(error),
      payload: describeLessonPayload(diagPayload),
    });
    handleFirestoreError(error, OperationType.WRITE, currentPath, {
      step,
      docExists,
      userDocRole,
      tokenEmailVerified: tokenDiag?.tokenEmailVerified ?? null,
      tokenHasEmail: tokenDiag?.tokenHasEmail ?? null,
      emailLowerMatchesBootstrap: tokenDiag?.emailLowerMatchesBootstrap ?? null,
      ruleFailures,
      approxBytes: estimateJsonBytes(diagPayload),
      payloadKeys: Object.keys(diagPayload),
    });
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
  const payload = sanitizePptPayload(data.lessonId, data as unknown as Record<string, unknown>);
  const approxBytes = estimateJsonBytes(payload);
  if (approxBytes > 920000) {
    throw new Error(
      'This PPT deck is too large for cloud sync because of large uploaded slide images. Use smaller images or switch a slide to a built-in cartoon illustration.'
    );
  }
  try {
    await setDoc(doc(db, 'ppt_content', payload.lessonId), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `ppt_content/${payload.lessonId}`);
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
  const payload = sanitizeVideoPayload(data.lessonId, data as unknown as Record<string, unknown>);
  const lessonId = String(payload.lessonId);
  try {
    await setDoc(doc(db, 'video_content', lessonId), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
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
  const payload = sanitizeAssignmentPayload(data.lessonId, data as unknown as Record<string, unknown>);
  try {
    await setDoc(doc(db, 'assignments', payload.lessonId), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `assignments/${payload.lessonId}`);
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
  const payload = sanitizeAnswerKeyPayload(data.lessonId, data as unknown as Record<string, unknown>);
  const lessonId = String(payload.lessonId);
  try {
    await setDoc(doc(db, 'answer_keys', lessonId), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `answer_keys/${lessonId}`);
  }
}

export async function fetchWeeklyWorksheet(lessonId: string): Promise<WeeklyWorksheet | null> {
  const cleanIdVal = sanitizeDocId(lessonId);
  if (!cleanIdVal) return null;
  try {
    const snap = await getDoc(doc(db, 'weekly_worksheets', cleanIdVal));
    return snap.exists() ? (snap.data() as WeeklyWorksheet) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `weekly_worksheets/${cleanIdVal}`);
  }
}

export async function saveWeeklyWorksheet(params: {
  lessonId: string;
  classId: string;
  status: 'ready' | 'published' | 'draft';
  worksheet: WeeklyWorksheet;
}) {
  const payload = sanitizeWeeklyWorksheetPayload(
    params.lessonId,
    params.classId,
    params.status,
    params.worksheet as unknown as Record<string, unknown>
  );
  const lessonId = String(payload.lessonId);
  try {
    await setDoc(doc(db, 'weekly_worksheets', lessonId), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `weekly_worksheets/${lessonId}`);
  }
}

export async function publishLessonBundle(lesson: Lesson, actor: { uid: string; name: string }) {
  const cleanIdVal = sanitizeDocId(lesson.id);
  let currentPath = `lessons/${cleanIdVal}`;
  try {
    const lessonRef = doc(db, 'lessons', cleanIdVal);
    // Always inspect all paired asset docs regardless of stale flags on the lesson doc
    const [pptSnap, vidSnap, assignSnap, weeklySnap] = await Promise.all([
      getDoc(doc(db, 'ppt_content', cleanIdVal)),
      getDoc(doc(db, 'video_content', cleanIdVal)),
      getDoc(doc(db, 'assignments', cleanIdVal)),
      getDoc(doc(db, 'weekly_worksheets', cleanIdVal)),
    ]);

    const lessonStatusPatch: Record<string, unknown> = {
      status: 'published',
      updatedBy: sanitizeDocId(actor.uid),
      updatedByName: clampStr(actor.name, 160),
      updatedAt: serverTimestamp(),
      ...(pptSnap.exists() ? { pptStatus: 'ready' } : {}),
      ...(vidSnap.exists() ? { videoStatus: 'ready' } : {}),
      ...(assignSnap.exists() ? { assignmentStatus: 'ready' } : {}),
    };

    const batch = writeBatch(db);
    batch.update(lessonRef, lessonStatusPatch);
    if (pptSnap.exists()) {
      batch.update(doc(db, 'ppt_content', cleanIdVal), {
        status: 'published',
        updatedAt: serverTimestamp(),
      });
    }
    if (vidSnap.exists()) {
      batch.update(doc(db, 'video_content', cleanIdVal), {
        status: 'published',
        updatedAt: serverTimestamp(),
      });
    }
    if (assignSnap.exists()) {
      batch.update(doc(db, 'assignments', cleanIdVal), {
        status: 'published',
        updatedAt: serverTimestamp(),
      });
    }
    if (weeklySnap.exists()) {
      batch.update(doc(db, 'weekly_worksheets', cleanIdVal), {
        status: 'published',
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
    } catch (batchErr) {
      const errCode = (batchErr as { code?: string } | null)?.code;
      if (errCode !== 'permission-denied' && errCode !== 'not-found') throw batchErr;
      const tokenDiag = errCode === 'permission-denied' ? await refreshAuthTokenClaims() : null;
      console.warn('[publishLessonBundle] Batch failed, running per-document self-heal', {
        lessonId: cleanIdVal,
        errCode,
        tokenDiag,
      });

      currentPath = `lessons/${cleanIdVal}`;
      const lessonSnap = await getDoc(lessonRef);
      if (!lessonSnap.exists()) throw batchErr;
      const existingData = lessonSnap.data() as Record<string, unknown>;
      const cleanMerged = sanitizeLessonPayload({
        ...existingData,
        status: 'published',
        updatedBy: sanitizeDocId(actor.uid),
        updatedByName: clampStr(actor.name, 160),
        ...(pptSnap.exists() ? { pptStatus: 'ready' } : {}),
        ...(vidSnap.exists() ? { videoStatus: 'ready' } : {}),
        ...(assignSnap.exists() ? { assignmentStatus: 'ready' } : {}),
      });
      const hadTimestamp = isFirestoreTimestampLike(existingData.createdAt);
      try {
        await setDoc(lessonRef, {
          ...cleanMerged,
          createdAt: hadTimestamp ? existingData.createdAt : serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (healErr) {
        const healCode = (healErr as { code?: string } | null)?.code;
        if (healCode !== 'permission-denied' || !hadTimestamp) throw healErr;
        await setDoc(lessonRef, {
          ...cleanMerged,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (pptSnap.exists()) {
        currentPath = `ppt_content/${cleanIdVal}`;
        const cleanedPpt = sanitizePptPayload(cleanIdVal, {
          ...(pptSnap.data() as Record<string, unknown>),
          classId: cleanMerged.classId,
          status: 'published',
        });
        await setDoc(doc(db, 'ppt_content', cleanIdVal), {
          ...cleanedPpt,
          updatedAt: serverTimestamp(),
        });
      }
      if (vidSnap.exists()) {
        currentPath = `video_content/${cleanIdVal}`;
        const cleanedVid = sanitizeVideoPayload(cleanIdVal, {
          ...(vidSnap.data() as Record<string, unknown>),
          classId: cleanMerged.classId,
          status: 'published',
        });
        await setDoc(doc(db, 'video_content', cleanIdVal), {
          ...cleanedVid,
          updatedAt: serverTimestamp(),
        });
      }
      if (assignSnap.exists()) {
        currentPath = `assignments/${cleanIdVal}`;
        const cleanedAssign = sanitizeAssignmentPayload(cleanIdVal, {
          ...(assignSnap.data() as Record<string, unknown>),
          classId: cleanMerged.classId,
          status: 'published',
        });
        await setDoc(doc(db, 'assignments', cleanIdVal), {
          ...cleanedAssign,
          updatedAt: serverTimestamp(),
        });
      }
      if (weeklySnap.exists()) {
        currentPath = `weekly_worksheets/${cleanIdVal}`;
        const cleanedWeekly = sanitizeWeeklyWorksheetPayload(
          cleanIdVal,
          String(cleanMerged.classId || lesson.classId || 'class_4'),
          'published',
          weeklySnap.data() as Record<string, unknown>
        );
        await setDoc(doc(db, 'weekly_worksheets', cleanIdVal), {
          ...cleanedWeekly,
          updatedAt: serverTimestamp(),
        });
      }
    }
    await logAuditEvent({
      actorId: actor.uid,
      actorName: actor.name,
      action: 'lesson_published',
      targetType: 'lesson',
      targetId: cleanIdVal,
      summary: `Published Day ${lesson.dayNumber}: ${lesson.title}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, currentPath);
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
