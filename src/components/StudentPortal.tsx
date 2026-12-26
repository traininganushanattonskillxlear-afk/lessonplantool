import {
  ArrowRight,
  Bookmark,
  BookOpen,
  CalendarCheck2,
  ClipboardCheck,
  Download,
  FileArchive,
  GraduationCap,
  Layers,
  LayoutDashboard,
  Loader2,
  Presentation,
  Search,
  UserCircle2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  downloadAssignmentPdf,
  downloadLessonZip,
  downloadPptxDeck,
  downloadQuizPdf,
  downloadTheoryPdf,
} from '../lib/apiClient.ts';
import {
  fetchAnswerKey,
  fetchAssignment,
  fetchPptContent,
  fetchVideoContent,
  updateUserProfile,
} from '../lib/curriculumService.ts';
import {
  buildSaturdayHomework,
  buildSundayPreRead,
  findPairedSaturdayLesson,
  findPairedSundayLesson,
  getLessonWeekendLabel,
} from '../lib/weekendPrep.ts';
import type {
  Chapter,
  ClassLevel,
  Lesson,
  StudentProgress,
  Subject,
  UserProfile,
} from '../types/curriculum.ts';
import { LessonViewer, type LessonViewerTab } from './LessonViewer.tsx';

export type StudentNavKey =
  | 'dashboard'
  | 'curriculum'
  | 'assignments'
  | 'progress'
  | 'downloads'
  | 'profile';

interface StudentPortalProps {
  activeNav: StudentNavKey;
  navResetTick?: number;
  onChangeNav: (key: StudentNavKey) => void;
  profile: UserProfile;
  classes: ClassLevel[];
  subjects: Subject[];
  chapters: Chapter[];
  lessons: Lesson[];
  progressList: StudentProgress[];
  searchQuery: string;
  isStaff: boolean;
  onRefreshProgress: () => void;
  onProfileUpdated: (patch: Partial<UserProfile>) => void;
}

export function StudentPortal({
  activeNav,
  navResetTick = 0,
  onChangeNav,
  profile,
  classes,
  subjects,
  chapters,
  lessons,
  progressList,
  searchQuery,
  isStaff,
  onRefreshProgress,
  onProfileUpdated,
}: StudentPortalProps) {
  const storeKey = `skillx_student_view_${profile.uid}`;
  const saved = useMemo(() => {
    try {
      const raw = localStorage.getItem(storeKey);
      return raw
        ? (JSON.parse(raw) as Partial<{
            selectedClassId: string;
            selectedSubjectId: string;
            activeLessonId: string | null;
            activeLessonTab: LessonViewerTab;
          }>)
        : {};
    } catch {
      return {};
    }
  }, [storeKey]);

  const [selectedClassId, setSelectedClassId] = useState<string>(
    saved.selectedClassId || profile.classId || classes[0]?.id || 'class_4'
  );
  const effectiveClassId =
    classes.length === 0 || classes.some((c) => c.id === selectedClassId)
      ? selectedClassId
      : classes[0]?.id || selectedClassId;
  const classSubjects = useMemo(
    () => subjects.filter((s) => s.classId === effectiveClassId),
    [subjects, effectiveClassId]
  );
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(saved.selectedSubjectId || '');
  const effectiveSubjectId =
    classSubjects.some((s) => s.id === selectedSubjectId)
      ? selectedSubjectId
      : classSubjects[0]?.id || '';

  const [activeLessonId, setActiveLessonId] = useState<string | null>(saved.activeLessonId || null);
  const [activeLessonTab, setActiveLessonTab] = useState<LessonViewerTab>(
    saved.activeLessonTab || 'all'
  );

  useEffect(() => {
    try {
      localStorage.setItem(
        storeKey,
        JSON.stringify({ selectedClassId: effectiveClassId, selectedSubjectId: effectiveSubjectId, activeLessonId, activeLessonTab })
      );
    } catch {
      // ignore storage errors
    }
  }, [storeKey, effectiveClassId, effectiveSubjectId, activeLessonId, activeLessonTab]);

  // Whenever the user clicks any sidebar menu item (including re-clicking the active one), exit the open lesson view
  useEffect(() => {
    if (navResetTick > 0) {
      setActiveLessonId(null);
    }
  }, [activeNav, navResetTick]);

  const [displayName, setDisplayName] = useState(profile.name);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  useEffect(() => {
    setDisplayName(profile.name);
  }, [profile.name]);

  const publishedLessons = useMemo(
    () => lessons.filter((l) => l.status === 'published' || isStaff),
    [lessons, isStaff]
  );

  const currentLessons = useMemo(
    () =>
      publishedLessons
        .filter((l) => l.classId === effectiveClassId && (!effectiveSubjectId || l.subjectId === effectiveSubjectId))
        .sort((a, b) => a.dayNumber - b.dayNumber),
    [publishedLessons, effectiveClassId, effectiveSubjectId]
  );

  const currentChapters = useMemo(
    () =>
      chapters
        .filter((ch) => ch.classId === effectiveClassId && (!effectiveSubjectId || ch.subjectId === effectiveSubjectId))
        .sort((a, b) => a.orderIndex - b.orderIndex),
    [chapters, effectiveClassId, effectiveSubjectId]
  );

  const progressMap = useMemo(() => {
    const map = new Map<string, StudentProgress>();
    for (const p of progressList) map.set(p.lessonId, p);
    return map;
  }, [progressList]);

  const completedInSubject = currentLessons.filter(
    (l) => progressMap.get(l.id)?.status === 'completed' || progressMap.get(l.id)?.theoryCompleted
  ).length;
  const pct = currentLessons.length > 0 ? Math.round((completedInSubject / currentLessons.length) * 100) : 0;

  const todayLesson =
    currentLessons.find((l) => progressMap.get(l.id)?.status !== 'completed') ||
    currentLessons[0] ||
    null;

  const globalSearchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return publishedLessons.filter((l) => {
      const cls = classes.find((c) => c.id === l.classId)?.className || '';
      const sub = subjects.find((s) => s.id === l.subjectId)?.subjectName || '';
      return [l.title, l.chapterName, l.topicName, l.subtopic, l.definition, cls, sub]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [searchQuery, publishedLessons, classes, subjects]);

  const openLesson = (lessonId: string, tab: LessonViewerTab = 'all') => {
    setActiveLessonTab(tab);
    setActiveLessonId(lessonId);
  };

  const handleSaveClass = async (classId: string) => {
    setSelectedClassId(classId);
    try {
      await updateUserProfile(profile.uid, { classId });
      onProfileUpdated({ classId });
    } catch {
      // ignore non-blocking preference save failure
    }
  };

  const handleProfileSave = async () => {
    setSavingProfile(true);
    setProfileSaved(false);
    setProfileError(null);
    const trimmed = displayName.trim() || profile.name;
    try {
      await updateUserProfile(profile.uid, { name: trimmed, classId: effectiveClassId });
      onProfileUpdated({ name: trimmed, classId: effectiveClassId });
      setProfileSaved(true);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Could not save your profile right now.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleDownloadPdf = async (lesson: Lesson) => {
    setDownloadError(null);
    setDownloadingId(`pdf_${lesson.id}`);
    try {
      const cls = classes.find((c) => c.id === lesson.classId)?.className || 'Class 4';
      const sub = subjects.find((s) => s.id === lesson.subjectId)?.subjectName || 'AI';
      await downloadTheoryPdf(lesson, cls, sub);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'Could not download Theory PDF.');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDownloadPptx = async (lesson: Lesson) => {
    setDownloadError(null);
    setDownloadingId(`ppt_${lesson.id}`);
    try {
      const cls = classes.find((c) => c.id === lesson.classId)?.className || 'Class 4';
      const sub = subjects.find((s) => s.id === lesson.subjectId)?.subjectName || 'AI';
      const ppt = await fetchPptContent(lesson.id);
      if (!ppt || !ppt.slides?.length) {
        setDownloadError(`PPT slides are not prepared for Day ${lesson.dayNumber} yet.`);
        return;
      }
      await downloadPptxDeck(lesson, ppt, cls, sub);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'Could not download PPTX deck.');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDownloadQuiz = async (lesson: Lesson, withAnswers: boolean) => {
    setDownloadError(null);
    setDownloadingId(`${withAnswers ? 'quizqa' : 'quizq'}_${lesson.id}`);
    try {
      if (!lesson.quizQuestions?.length) {
        setDownloadError(`Quiz questions are not prepared for Day ${lesson.dayNumber} yet.`);
        return;
      }
      const cls = classes.find((c) => c.id === lesson.classId)?.className || 'Class 4';
      const sub = subjects.find((s) => s.id === lesson.subjectId)?.subjectName || 'AI';
      await downloadQuizPdf(lesson, cls, sub, withAnswers);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'Could not download Quiz PDF.');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDownloadAssignment = async (lesson: Lesson, withAnswers: boolean) => {
    setDownloadError(null);
    setDownloadingId(`${withAnswers ? 'assignqa' : 'assignq'}_${lesson.id}`);
    try {
      const cls = classes.find((c) => c.id === lesson.classId)?.className || 'Class 4';
      const sub = subjects.find((s) => s.id === lesson.subjectId)?.subjectName || 'AI';
      const [assignment, answerKey] = await Promise.all([
        fetchAssignment(lesson.id),
        withAnswers && isStaff ? fetchAnswerKey(lesson.id).catch(() => null) : Promise.resolve(null),
      ]);
      if (!assignment) {
        setDownloadError(`Assignment is not prepared for Day ${lesson.dayNumber} yet.`);
        return;
      }
      if (withAnswers && !answerKey) {
        setDownloadError(`Answer key is not available for Day ${lesson.dayNumber} yet.`);
        return;
      }
      await downloadAssignmentPdf(lesson, assignment, cls, sub, withAnswers ? answerKey : null, withAnswers);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'Could not download Assignment PDF.');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDownloadBundle = async (lesson: Lesson) => {
    setDownloadError(null);
    setDownloadingId(`zip_${lesson.id}`);
    try {
      const cls = classes.find((c) => c.id === lesson.classId)?.className || 'Class 4';
      const sub = subjects.find((s) => s.id === lesson.subjectId)?.subjectName || 'AI';
      const [ppt, assignment, video, answerKey] = await Promise.all([
        fetchPptContent(lesson.id).catch(() => null),
        fetchAssignment(lesson.id).catch(() => null),
        fetchVideoContent(lesson.id).catch(() => null),
        isStaff ? fetchAnswerKey(lesson.id).catch(() => null) : Promise.resolve(null),
      ]);
      await downloadLessonZip({
        lesson,
        className: cls,
        subjectName: sub,
        ppt,
        assignment,
        answerKey: isStaff ? answerKey : null,
        video,
        includeQuizAnswers: isStaff,
      });
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : 'Could not download complete lesson ZIP.');
    } finally {
      setDownloadingId(null);
    }
  };

  // Active lesson view overrides tabs
  const activeLesson = activeLessonId ? publishedLessons.find((l) => l.id === activeLessonId) : null;
  if (activeLesson) {
    const clsLabel = classes.find((c) => c.id === activeLesson.classId)?.className || 'Class 4';
    const subLabel = subjects.find((s) => s.id === activeLesson.subjectId)?.subjectName || 'AI';
    return (
      <LessonViewer
        lesson={activeLesson}
        classNameLabel={clsLabel}
        subjectNameLabel={subLabel}
        chapterLessons={currentLessons.filter((l) => l.chapterId === activeLesson.chapterId)}
        allSubjectLessons={currentLessons}
        onSelectLesson={(lessonId, nextTab) => openLesson(lessonId, nextTab || 'all')}
        actorName={profile.name}
        totalDaysInSubject={currentLessons.length || 1}
        completedDaysCount={completedInSubject}
        progress={progressMap.get(activeLesson.id) || null}
        studentId={profile.uid}
        isStaff={isStaff}
        initialTab={activeLessonTab}
        onTabChange={setActiveLessonTab}
        onBack={() => setActiveLessonId(null)}
        onProgressUpdated={onRefreshProgress}
      />
    );
  }

  // Global search results overlay inside main canvas
  if (searchQuery.trim().length > 0) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <Search className="w-4 h-4" />
          Showing {globalSearchMatches.length} lesson{globalSearchMatches.length === 1 ? '' : 's'} for “{searchQuery}”
        </div>
        {globalSearchMatches.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
            No published lessons matched your search. Try searching for a topic like “AI”, “Machine Learning”, or “Pattern”.
          </div>
        ) : (
          <div className="grid gap-3">
            {globalSearchMatches.map((l) => {
              const cls = classes.find((c) => c.id === l.classId)?.className || '';
              const sub = subjects.find((s) => s.id === l.subjectId)?.subjectName || '';
              return (
                <button
                  key={l.id}
                  onClick={() => openLesson(l.id)}
                  className="text-left bg-white border border-slate-200 rounded-xl p-5 hover:border-[#0284C7] transition-colors cursor-pointer flex items-center justify-between gap-4"
                >
                  <div>
                    <div className="text-xs text-slate-500 mb-1">
                      {cls} → {sub} → {l.chapterName || 'Chapter'} → Day {l.dayNumber}
                    </div>
                    <div className="font-display font-bold text-[#0B1B4A]">{l.title}</div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-[#0284C7] shrink-0" />
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  const selectedClassName = classes.find((c) => c.id === effectiveClassId)?.className || 'Class 4';
  const selectedSubjectName = classSubjects.find((s) => s.id === effectiveSubjectId)?.subjectName || 'No subject yet';

  return (
    <div className="space-y-6">
      {/* Persistent Class & Subject Selector */}
      {activeNav !== 'profile' && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-xs font-medium text-slate-500">Select Class</label>
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {classes.length === 0 ? (
                <span className="px-3 py-1 text-xs text-slate-500">No classes available yet</span>
              ) : (
                classes.map((cls) => (
                  <button
                    key={cls.id}
                    onClick={() => void handleSaveClass(cls.id)}
                    className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      effectiveClassId === cls.id
                        ? 'bg-white text-[#0B1B4A] shadow-sm'
                        : 'text-slate-600 hover:text-[#0B1B4A]'
                    }`}
                  >
                    {cls.className}
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="subject-select" className="text-xs font-medium text-slate-500">
              Subject
            </label>
            <select
              id="subject-select"
              value={effectiveSubjectId}
              onChange={(e) => setSelectedSubjectId(e.target.value)}
              className="px-3 py-1.5 text-xs font-medium bg-[#F8FAFC] border border-slate-200 rounded-lg text-[#0B1B4A] focus:outline-none focus:ring-2 focus:ring-[#0284C7]/30"
            >
              {classSubjects.length === 0 ? (
                <option value="">No subjects available</option>
              ) : (
                classSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.subjectName}
                  </option>
                ))
              )}
            </select>
          </div>
        </div>
      )}

      {/* STUDENT DASHBOARD */}
      {activeNav === 'dashboard' && (
        <div className="space-y-6">
          <div className="grid lg:grid-cols-12 gap-6 items-stretch">
            {/* My Learning Progress Card */}
            <div className="lg:col-span-5 bg-white border border-slate-200/80 rounded-2xl overflow-hidden flex flex-col justify-between">
              <div className="h-1 w-full bg-[#00A8E8]" />
              <div className="p-6 flex-1 flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2 text-xs text-slate-500 mb-2">
                    <LayoutDashboard className="w-3.5 h-3.5 text-[#00A8E8]" />
                    My Learning
                  </div>
                  <h1 className="font-display text-2xl font-bold text-[#0B1B4A]">
                    {selectedClassName}
                  </h1>
                  <p className="text-sm text-slate-600 mt-0.5">{selectedSubjectName}</p>
                </div>

                <div className="mt-8">
                  <div className="flex items-baseline justify-between mb-2">
                    <span className="text-xs text-slate-500">Overall Course Progress</span>
                    <span className="font-display text-3xl font-bold text-[#0B1B4A] tabular-nums">{pct}%</span>
                  </div>
                  <div className="w-full h-2.5 bg-[#EEF4FB] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#7CB518] rounded-full transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-500 mt-3 tabular-nums">
                    <span>{completedInSubject} / {currentLessons.length} days completed</span>
                    <span>{progressList.filter((p) => p.bookmarked).length} bookmarked</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Today's Lesson Hero Card */}
            <div className="lg:col-span-7 bg-[#0B1B4A] text-white rounded-2xl overflow-hidden flex flex-col justify-between">
              <div className="h-1.5 w-full flex shrink-0">
                <div className="flex-1 bg-[#00A8E8]" />
                <div className="flex-1 bg-[#F15A29]" />
                <div className="flex-1 bg-[#7CB518]" />
                <div className="flex-1 bg-[#FBB03B]" />
              </div>
              <div className="p-6 sm:p-8 flex-1 flex flex-col justify-between">
                {todayLesson ? (
                  <>
                    <div>
                      <div className="text-xs text-[#7DD3FC] font-medium mb-2 tabular-nums">
                        Today’s Lesson · Day {todayLesson.dayNumber} ({getLessonWeekendLabel(todayLesson)}) · {todayLesson.chapterName || 'Chapter'}
                        {todayLesson.scheduledDate ? ` · ${todayLesson.scheduledDate}` : ''}
                      </div>
                      <h2 className="font-display text-2xl sm:text-3xl font-bold leading-tight mb-3">
                        {todayLesson.title}
                      </h2>
                      <p className="text-sm text-slate-200 leading-relaxed max-w-xl">
                        {todayLesson.hook || todayLesson.learningObjective || 'Start today’s story-first lesson to learn with real-world examples.'}
                      </p>
                    </div>
                    <div className="mt-8 flex flex-wrap items-center gap-3">
                      <button
                        onClick={() => openLesson(todayLesson.id, 'all')}
                        className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#00A8E8] text-[#06102E] text-sm font-semibold rounded-lg hover:bg-sky-300 transition-colors cursor-pointer"
                      >
                        <BookOpen className="w-4 h-4" />
                        Start Lesson
                      </button>
                      <button
                        onClick={() => openLesson(todayLesson.id, 'ppt')}
                        className="inline-flex items-center gap-2 px-4 py-2.5 bg-white/10 text-white text-sm font-medium rounded-lg hover:bg-white/20 transition-colors cursor-pointer"
                      >
                        <Presentation className="w-4 h-4" />
                        View PPT
                      </button>
                      <button
                        onClick={() => openLesson(todayLesson.id, 'assignment')}
                        className="inline-flex items-center gap-2 px-4 py-2.5 bg-white/10 text-white text-sm font-medium rounded-lg hover:bg-white/20 transition-colors cursor-pointer"
                      >
                        <ClipboardCheck className="w-4 h-4" />
                        View Assignment
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="py-8">
                    <GraduationCap className="w-8 h-8 text-sky-300 mb-3" />
                    <h2 className="font-display text-2xl font-bold mb-2">No published lessons yet</h2>
                    <p className="text-sm text-slate-300 max-w-md">
                      {isStaff
                        ? 'Open the Admin Panel to seed starter Classes 4–9 or upload a syllabus to generate daily lessons.'
                        : 'Your teacher is preparing lessons for this class and subject. Check another class or check back soon.'}
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Weekend Study Plan: Saturday Homework & Sunday Pre-Class Reading */}
          {todayLesson && (() => {
            const satLesson = findPairedSaturdayLesson(todayLesson, currentLessons);
            const sunLesson = findPairedSundayLesson(todayLesson, currentLessons);
            if (!satLesson && !sunLesson) return null;
            const satHw = satLesson ? buildSaturdayHomework(satLesson) : [];
            const sunPrep = sunLesson ? buildSundayPreRead(sunLesson) : null;
            return (
              <div className="grid lg:grid-cols-2 gap-6 items-stretch">
                {satLesson && (
                  <div className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden flex flex-col justify-between">
                    <div className="h-1 w-full bg-[#F15A29]" />
                    <div className="p-6 flex-1 flex flex-col justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2 text-xs font-semibold text-[#F15A29] mb-1">
                          <CalendarCheck2 className="w-4 h-4" />
                          Saturday Homework · Day {satLesson.dayNumber}
                        </div>
                        <h3 className="font-display text-lg font-bold text-[#0B1B4A] mb-2">
                          Practice: {satLesson.title}
                        </h3>
                        <ul className="space-y-2 text-sm text-slate-700">
                          {satHw.slice(0, 3).map((item, idx) => (
                            <li key={item.id} className="flex items-start gap-2.5">
                              <span className="font-mono text-xs font-bold text-[#F15A29] mt-0.5 tabular-nums">
                                {idx + 1}.
                              </span>
                              <span>
                                <strong className="text-[#0B1B4A]">{item.label}:</strong> {item.detail}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                      <button
                        onClick={() => openLesson(satLesson.id, 'assignment')}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F15A29] hover:underline self-start cursor-pointer"
                      >
                        Open Saturday Lesson & Homework
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                {sunPrep && (
                  <div className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden flex flex-col justify-between">
                    <div className="h-1 w-full bg-[#00A8E8]" />
                    <div className="p-6 flex-1 flex flex-col justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2 text-xs font-semibold text-[#0284C7] mb-1">
                          <BookOpen className="w-4 h-4" />
                          Before Coming to Sunday’s Class · Day {sunPrep.lesson.dayNumber}
                        </div>
                        <h3 className="font-display text-lg font-bold text-[#0B1B4A] mb-2">
                          Pre-Read: {sunPrep.topicLabel}
                        </h3>
                        <p className="text-sm text-slate-700 leading-relaxed mb-3">
                          {sunPrep.teaser}
                        </p>
                        {sunPrep.keyTerms.length > 0 && (
                          <div className="text-xs text-slate-600 mb-2">
                            <strong className="text-[#0B1B4A]">Words to glance at:</strong>{' '}
                            {sunPrep.keyTerms.join(', ')}
                          </div>
                        )}
                        <div className="text-xs text-slate-600">
                          <strong className="text-[#0B1B4A]">Think before class:</strong>{' '}
                          {sunPrep.prepQuestions[0]}
                        </div>
                      </div>
                      <button
                        onClick={() => openLesson(sunPrep.lesson.id, 'all')}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0284C7] hover:underline self-start cursor-pointer"
                      >
                        Go Through Sunday’s Topic Now
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Upcoming Lessons List */}
          <div className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#0B1B4A]">
                Day-Wise Curriculum ({selectedClassName} · {selectedSubjectName})
              </h3>
              <button
                onClick={() => onChangeNav('curriculum')}
                className="text-xs font-medium text-[#0284C7] hover:underline cursor-pointer"
              >
                View All
              </button>
            </div>
            {currentLessons.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No lessons published for this selection yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {currentLessons.slice(0, 6).map((l) => {
                  const p = progressMap.get(l.id);
                  const stateLabel =
                    p?.status === 'completed'
                      ? 'Completed'
                      : p?.status === 'in_progress'
                        ? 'In Progress'
                        : 'Not Started';
                  return (
                    <button
                      key={l.id}
                      onClick={() => openLesson(l.id)}
                      className="w-full text-left px-6 py-4 flex items-center justify-between gap-4 hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-4 min-w-0">
                        <span className="font-mono text-xs font-medium text-[#0284C7] tabular-nums w-12 shrink-0">
                          Day {l.dayNumber}
                        </span>
                        <div className="min-w-0">
                          <div className="font-medium text-sm text-[#0B1B4A] truncate">{l.title}</div>
                          <div className="text-xs text-slate-500 truncate">
                            {l.chapterName}
                            {l.scheduledDate ? ` · ${l.scheduledDate}` : ''}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-4 shrink-0 text-xs">
                        {p?.bookmarked && <Bookmark className="w-3.5 h-3.5 text-amber-500" fill="currentColor" />}
                        <span
                          className={
                            p?.status === 'completed'
                              ? 'text-emerald-700 font-medium'
                              : p?.status === 'in_progress'
                                ? 'text-[#0284C7] font-medium'
                                : 'text-slate-500'
                          }
                        >
                          {stateLabel}
                        </span>
                        <ArrowRight className="w-4 h-4 text-slate-400" />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* CURRICULUM */}
      {activeNav === 'curriculum' && (
        <div className="space-y-6">
          <h1 className="font-display text-2xl font-bold text-[#0B1B4A]">
            {selectedClassName} · {selectedSubjectName} Curriculum
          </h1>
          {currentChapters.length === 0 && currentLessons.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              No chapters published for this subject yet.
            </div>
          ) : (() => {
            const matchedChapterIds = new Set(currentChapters.map((c) => c.id));
            const unmappedLessons = currentLessons.filter((l) => !matchedChapterIds.has(l.chapterId));
            const chapterBlocks = currentChapters.length > 0 ? currentChapters : [];
            return (
              <>
                {chapterBlocks.map((ch) => {
                  const chLessons = currentLessons.filter((l) => l.chapterId === ch.id);
                  if (chLessons.length === 0) return null;
                  return (
                    <div key={ch.id} className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                      <div className="px-6 py-4 bg-[#F8FAFC] border-b border-slate-200 flex items-center justify-between gap-4">
                        <div>
                          <div className="text-xs text-slate-500">Chapter {ch.chapterNumber}</div>
                          <h2 className="font-display text-lg font-bold text-[#0B1B4A]">{ch.chapterName}</h2>
                        </div>
                        <Layers className="w-4 h-4 text-slate-400" />
                      </div>
                      <div className="divide-y divide-slate-100">
                        {chLessons.map((l) => {
                          const p = progressMap.get(l.id);
                          return (
                            <div key={l.id} className="px-6 py-4 flex flex-wrap items-center justify-between gap-4">
                              <div>
                                <div className="text-xs font-mono text-[#0284C7] tabular-nums">
                                  Day {l.dayNumber} · {p?.status === 'completed' ? 'Completed ✓' : p?.theoryCompleted ? 'Theory done' : 'Upcoming'}
                                </div>
                                <div className="font-medium text-[#0B1B4A] mt-0.5">{l.title}</div>
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  onClick={() => openLesson(l.id, 'all')}
                                  className="px-3 py-1.5 text-xs font-medium bg-[#0B1B4A] text-white rounded-lg hover:bg-[#132866] cursor-pointer"
                                >
                                  Open Lesson
                                </button>
                                <button
                                  onClick={() => openLesson(l.id, 'ppt')}
                                  className="px-3 py-1.5 text-xs font-medium border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
                                >
                                  PPT
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
                {unmappedLessons.length > 0 && (
                  <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                    <div className="px-6 py-4 bg-[#F8FAFC] border-b border-slate-200 flex items-center justify-between gap-4">
                      <div>
                        <div className="text-xs text-slate-500">Additional</div>
                        <h2 className="font-display text-lg font-bold text-[#0B1B4A]">Lessons</h2>
                      </div>
                      <Layers className="w-4 h-4 text-slate-400" />
                    </div>
                    <div className="divide-y divide-slate-100">
                      {unmappedLessons.map((l) => {
                        const p = progressMap.get(l.id);
                        return (
                          <div key={l.id} className="px-6 py-4 flex flex-wrap items-center justify-between gap-4">
                            <div>
                              <div className="text-xs font-mono text-[#0284C7] tabular-nums">
                                Day {l.dayNumber} · {p?.status === 'completed' ? 'Completed ✓' : p?.theoryCompleted ? 'Theory done' : 'Upcoming'}
                              </div>
                              <div className="font-medium text-[#0B1B4A] mt-0.5">{l.title}</div>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                onClick={() => openLesson(l.id, 'all')}
                                className="px-3 py-1.5 text-xs font-medium bg-[#0B1B4A] text-white rounded-lg hover:bg-[#132866] cursor-pointer"
                              >
                                Open Lesson
                              </button>
                              <button
                                onClick={() => openLesson(l.id, 'ppt')}
                                className="px-3 py-1.5 text-xs font-medium border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
                              >
                                PPT
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            );
          })()}
        </div>
      )}

      {/* ASSIGNMENTS */}
      {activeNav === 'assignments' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100">
            <h1 className="font-display text-xl font-bold text-[#0B1B4A]">Daily Assignments</h1>
          </div>
          {currentLessons.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">No assignments available yet.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {currentLessons.map((l) => {
                const p = progressMap.get(l.id);
                return (
                  <div key={l.id} className="px-6 py-4 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-xs text-slate-500 tabular-nums">
                        Day {l.dayNumber} · {l.chapterName}
                      </div>
                      <div className="font-medium text-[#0B1B4A]">{l.title} — Practice</div>
                    </div>
                    <div className="flex items-center gap-4">
                      <span className={`text-xs font-medium ${p?.assignmentSubmitted ? 'text-emerald-700' : 'text-amber-700'}`}>
                        {p?.assignmentSubmitted ? 'Submitted ✓' : 'Pending'}
                      </span>
                      <button
                        onClick={() => openLesson(l.id, 'assignment')}
                        className="px-3.5 py-1.5 text-xs font-medium bg-[#0B1B4A] text-white rounded-lg hover:bg-[#132866] cursor-pointer"
                      >
                        {p?.assignmentSubmitted ? 'Review' : 'Start'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* PROGRESS */}
      {activeNav === 'progress' && (
        <div className="space-y-6">
          <div className="grid sm:grid-cols-3 gap-5">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="text-xs text-slate-500 mb-1">Completed Lessons</div>
              <div className="font-display text-3xl font-bold text-[#0B1B4A] tabular-nums">
                {progressList.filter((p) => p.theoryCompleted).length}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="text-xs text-slate-500 mb-1">Assignments Submitted</div>
              <div className="font-display text-3xl font-bold text-[#65A30D] tabular-nums">
                {progressList.filter((p) => p.assignmentSubmitted).length}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="text-xs text-slate-500 mb-1">Slides Reviewed</div>
              <div className="font-display text-3xl font-bold text-[#0284C7] tabular-nums">
                {progressList.filter((p) => p.pptViewed).length}
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100">
              <h2 className="font-display text-lg font-bold text-[#0B1B4A]">Lesson Progress History</h2>
            </div>
            {currentLessons.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                No lessons available for {selectedClassName} · {selectedSubjectName} yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-[#F8FAFC] text-xs text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-6 py-3 font-medium">Day</th>
                      <th className="px-6 py-3 font-medium">Lesson</th>
                      <th className="px-6 py-3 font-medium">Theory</th>
                      <th className="px-6 py-3 font-medium">PPT</th>
                      <th className="px-6 py-3 font-medium">Assignment</th>
                      <th className="px-6 py-3 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {currentLessons.map((l) => {
                      const p = progressMap.get(l.id);
                      return (
                        <tr
                          key={l.id}
                          onClick={() => openLesson(l.id, 'all')}
                          className="hover:bg-slate-50 cursor-pointer"
                        >
                          <td className="px-6 py-3 font-mono text-xs tabular-nums">Day {l.dayNumber}</td>
                          <td className="px-6 py-3 font-medium text-[#0B1B4A]">{l.title}</td>
                          <td className="px-6 py-3 text-xs">{p?.theoryCompleted ? 'Done ✓' : 'Pending'}</td>
                          <td className="px-6 py-3 text-xs">{p?.pptViewed ? 'Viewed ✓' : 'Pending'}</td>
                          <td className="px-6 py-3 text-xs">{p?.assignmentSubmitted ? 'Submitted ✓' : 'Pending'}</td>
                          <td className="px-6 py-3 text-xs font-medium text-slate-700 capitalize">
                            {(p?.status || 'not_started').replace('_', ' ')}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* DOWNLOADS */}
      {activeNav === 'downloads' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100">
            <h1 className="font-display text-xl font-bold text-[#0B1B4A]">Lesson Downloads</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Download Theory PDFs, Quiz PDFs (Questions only{isStaff ? ' & Questions + Answers' : ''}), Assignment PDFs (Questions only{isStaff ? ' & Questions + Answers' : ''}), PPTX Decks, or Complete ZIP packs.
            </p>
            {downloadError && (
              <div className="mt-3 text-xs text-red-700 bg-red-50 border border-red-200 px-3 py-2 rounded-lg">
                {downloadError}
              </div>
            )}
          </div>
          {currentLessons.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">No downloadable lessons yet.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {currentLessons.map((l) => (
                <div key={l.id} className="px-6 py-4 flex flex-col gap-3">
                  <div>
                    <div className="font-mono text-xs text-[#0284C7] tabular-nums">Day {l.dayNumber}</div>
                    <div className="font-medium text-[#0B1B4A]">{l.title}</div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => void handleDownloadPdf(l)}
                      disabled={downloadingId === `pdf_${l.id}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-60"
                    >
                      {downloadingId === `pdf_${l.id}` ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                      Theory PDF
                    </button>
                    <button
                      onClick={() => void handleDownloadQuiz(l, false)}
                      disabled={downloadingId === `quizq_${l.id}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-amber-300 text-amber-900 bg-amber-50 rounded-lg hover:bg-amber-100 cursor-pointer disabled:opacity-60"
                    >
                      {downloadingId === `quizq_${l.id}` ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                      Quiz (Questions)
                    </button>
                    {isStaff && (
                      <button
                        onClick={() => void handleDownloadQuiz(l, true)}
                        disabled={downloadingId === `quizqa_${l.id}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#F15A29]/40 text-[#F15A29] bg-orange-50 rounded-lg hover:bg-orange-100 cursor-pointer disabled:opacity-60"
                      >
                        {downloadingId === `quizqa_${l.id}` ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                        Quiz (Q + Answers)
                      </button>
                    )}
                    <button
                      onClick={() => void handleDownloadAssignment(l, false)}
                      disabled={downloadingId === `assignq_${l.id}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 text-[#0B1B4A] rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-60"
                    >
                      {downloadingId === `assignq_${l.id}` ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ClipboardCheck className="w-3.5 h-3.5" />}
                      Assignment (Questions)
                    </button>
                    {isStaff && (
                      <button
                        onClick={() => void handleDownloadAssignment(l, true)}
                        disabled={downloadingId === `assignqa_${l.id}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-emerald-300 text-emerald-800 bg-emerald-50 rounded-lg hover:bg-emerald-100 cursor-pointer disabled:opacity-60"
                      >
                        {downloadingId === `assignqa_${l.id}` ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ClipboardCheck className="w-3.5 h-3.5" />}
                        Assignment (Q + Answers)
                      </button>
                    )}
                    <button
                      onClick={() => void handleDownloadPptx(l)}
                      disabled={downloadingId === `ppt_${l.id}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#0284C7]/40 text-[#0284C7] rounded-lg hover:bg-sky-50 cursor-pointer disabled:opacity-60"
                    >
                      {downloadingId === `ppt_${l.id}` ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Presentation className="w-3.5 h-3.5" />}
                      PPTX Deck
                    </button>
                    <button
                      onClick={() => void handleDownloadBundle(l)}
                      disabled={downloadingId === `zip_${l.id}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#0B1B4A] text-white rounded-lg hover:bg-[#132866] cursor-pointer disabled:opacity-60"
                    >
                      {downloadingId === `zip_${l.id}` ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileArchive className="w-3.5 h-3.5" />}
                      Complete ZIP
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* PROFILE */}
      {activeNav === 'profile' && (
        <div className="max-w-xl bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-3 pb-4 border-b border-slate-100">
            <UserCircle2 className="w-9 h-9 text-[#0B1B4A]" />
            <div>
              <h1 className="font-display text-xl font-bold text-[#0B1B4A]">My Profile</h1>
              <p className="text-xs text-slate-500">{profile.email} · {profile.role.replace('_', ' ')}</p>
            </div>
          </div>
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Display Name</label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0284C7]/30"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Default Class</label>
              <select
                value={effectiveClassId}
                onChange={(e) => setSelectedClassId(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0284C7]/30"
              >
                {classes.length === 0 ? (
                  <option value={effectiveClassId}>Class 4</option>
                ) : (
                  classes.map((c) => (
                    <option key={c.id} value={c.id}>{c.className}</option>
                  ))
                )}
              </select>
            </div>
            {profileError && (
              <div className="text-xs text-red-700 bg-red-50 border border-red-200 px-3 py-2 rounded-lg">
                {profileError}
              </div>
            )}
            {profileSaved && (
              <div className="text-xs text-emerald-700 font-medium">Profile saved across all devices!</div>
            )}
            <button
              onClick={() => void handleProfileSave()}
              disabled={savingProfile}
              className="px-5 py-2.5 bg-[#0B1B4A] text-white text-sm font-medium rounded-lg hover:bg-[#132866] cursor-pointer disabled:opacity-60"
            >
              {savingProfile ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
