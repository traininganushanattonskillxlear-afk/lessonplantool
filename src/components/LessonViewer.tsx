import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookOpen,
  CalendarCheck2,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileArchive,
  FlaskConical,
  HelpCircle,
  History,
  ImagePlus,
  Layers,
  Lightbulb,
  ListChecks,
  Loader2,
  Presentation,
  ShieldCheck,
  Sparkles,
  Upload,
  Video,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  apiGenerateAssignment,
  apiGenerateLesson,
  apiGeneratePpt,
  apiGeneratePractical,
  apiGenerateVideo,
  apiGenerateWeeklyAssignment,
  downloadAssignmentPdf,
  downloadLessonZip,
  downloadPptxDeck,
  downloadQuizPdf,
  downloadTheoryPdf,
  downloadWeeklyWorksheetPdf,
} from '../lib/apiClient.ts';
import {
  fetchAnswerKey,
  fetchAssignment,
  fetchLessonVersions,
  fetchPptContent,
  fetchVideoContent,
  fetchWeeklyWorksheet,
  saveAnswerKey,
  saveAssignment,
  saveLesson,
  savePptContent,
  saveVideoContent,
  saveWeeklyWorksheet,
  upsertStudentProgress,
} from '../lib/curriculumService.ts';
import {
  resolveSlideVisual,
  SLIDE_VISUAL_LIST,
  type SlideVisualKey,
} from '../lib/slideVisuals.ts';
import {
  buildSaturdayHomework,
  buildSundayPreRead,
  findPairedSundayLesson,
  getLessonWeekendLabel,
  isSaturdayLesson,
  isSundayLesson,
} from '../lib/weekendPrep.ts';
import type {
  AnswerKey,
  Assignment,
  Lesson,
  LessonVersion,
  PptContent,
  StudentProgress,
  VideoContent,
  WeeklyWorksheet,
} from '../types/curriculum.ts';

export type LessonViewerTab = 'all' | 'theory' | 'practical' | 'quiz' | 'assignment' | 'ppt' | 'video';

interface LessonViewerProps {
  lesson: Lesson;
  classNameLabel: string;
  subjectNameLabel: string;
  syllabusContext?: string;
  chapterLessons?: Lesson[];
  allSubjectLessons?: Lesson[];
  onSelectLesson?: (lessonId: string, tab?: LessonViewerTab) => void;
  actorName?: string;
  totalDaysInSubject: number;
  completedDaysCount: number;
  progress: StudentProgress | null;
  studentId: string;
  isStaff: boolean;
  initialTab?: LessonViewerTab;
  onTabChange?: (tab: LessonViewerTab) => void;
  onBack: () => void;
  onOpenEditor?: () => void;
  onProgressUpdated: () => void;
}

export function LessonViewer({
  lesson,
  classNameLabel,
  subjectNameLabel,
  syllabusContext = '',
  chapterLessons = [],
  allSubjectLessons = [],
  onSelectLesson,
  actorName = 'Teacher',
  totalDaysInSubject,
  completedDaysCount,
  progress,
  studentId,
  isStaff,
  initialTab = 'all',
  onTabChange,
  onBack,
  onOpenEditor,
  onProgressUpdated,
}: LessonViewerProps) {
  const [tab, setTab] = useState<LessonViewerTab>(initialTab);
  const [ppt, setPpt] = useState<PptContent | null>(null);
  const [video, setVideo] = useState<VideoContent | null>(null);
  const [assignment, setAssignment] = useState<Assignment | null>(null);
  const [answerKey, setAnswerKey] = useState<AnswerKey | null>(null);
  const [versions, setVersions] = useState<LessonVersion[]>([]);
  const [showAnswerKey, setShowAnswerKey] = useState(false);
  const [showSimpler, setShowSimpler] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const [showImagePicker, setShowImagePicker] = useState(false);
  const [slideIdx, setSlideIdx] = useState(0);
  const [loadingAssets, setLoadingAssets] = useState(true);
  const [saving, setSaving] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [weeklyWorksheet, setWeeklyWorksheet] = useState<WeeklyWorksheet | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedScript, setCopiedScript] = useState(false);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});
  const [quizSubmitted, setQuizSubmitted] = useState(false);
  const [responses, setResponses] = useState<Record<string, string>>(
    progress?.assignmentResponses || {}
  );

  useEffect(() => {
    setResponses(progress?.assignmentResponses || {});
  }, [progress]);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, lesson.id]);

  useEffect(() => {
    setQuizAnswers({});
    setQuizSubmitted(false);
  }, [lesson.id]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoadingAssets(true);
      setErrorMsg(null);
      setWeeklyWorksheet(null);
      try {
        const [pptData, vidData, assignData, keyData, verData, weeklyData] = await Promise.all([
          lesson.pptStatus === 'ready' || isStaff ? fetchPptContent(lesson.id).catch(() => null) : Promise.resolve(null),
          lesson.videoStatus === 'ready' || isStaff ? fetchVideoContent(lesson.id).catch(() => null) : Promise.resolve(null),
          lesson.assignmentStatus === 'ready' || isStaff ? fetchAssignment(lesson.id).catch(() => null) : Promise.resolve(null),
          isStaff ? fetchAnswerKey(lesson.id).catch(() => null) : Promise.resolve(null),
          isStaff ? fetchLessonVersions(lesson.id).catch(() => []) : Promise.resolve([]),
          fetchWeeklyWorksheet(lesson.id).catch(() => null),
        ]);
        if (!cancelled) {
          setPpt(pptData);
          setVideo(vidData);
          setAssignment(assignData);
          setAnswerKey(keyData);
          setVersions(verData);
          setWeeklyWorksheet(weeklyData);
          setSlideIdx(0);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : 'Unable to load lesson materials.');
        }
      } finally {
        if (!cancelled) setLoadingAssets(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [lesson.id, lesson.pptStatus, lesson.videoStatus, lesson.assignmentStatus, isStaff]);

  const markProgress = async (
    patch: Parameters<typeof upsertStudentProgress>[0]['patch'],
    successText?: string
  ) => {
    setSaving(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      await upsertStudentProgress({
        studentId,
        lesson,
        existing: progress,
        patch,
      });
      if (successText) setNotice(successText);
      onProgressUpdated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save progress.');
    } finally {
      setSaving(false);
    }
  };

  const scrollToSection = (sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleOpenTab = (next: LessonViewerTab) => {
    if (tab === 'all' && next !== 'all') {
      const targetId = `section-${next}`;
      if (document.getElementById(targetId)) {
        scrollToSection(targetId);
        if (next === 'ppt' && ppt && !progress?.pptViewed) {
          void markProgress({ pptViewed: true });
        }
        return;
      }
    }
    setTab(next);
    onTabChange?.(next);
    if (next === 'ppt' && ppt && !progress?.pptViewed) {
      void markProgress({ pptViewed: true });
    }
  };

  const handlePrepareBundle = async () => {
    setPreparing(true);
    setErrorMsg(null);
    setNotice('Preparing Theory, Practical, Quiz, Video Script & Assignment...');
    try {
      const { lesson: generated } = await apiGenerateLesson({
        className: classNameLabel,
        subjectName: subjectNameLabel,
        syllabusContext,
        chapterName: lesson.chapterName || 'Chapter',
        dayNumber: lesson.dayNumber,
        topicName: lesson.topicName || lesson.title,
        subtopic: lesson.subtopic || lesson.title,
        learningObjective: lesson.learningObjective,
      });
      const mergedLesson = { ...lesson, ...generated };
      const nextVersion = (lesson.versionNumber || 1) + 1;

      const [assignPacket, videoPacket] = await Promise.all([
        apiGenerateAssignment({
          className: classNameLabel,
          subjectName: subjectNameLabel,
          lesson: mergedLesson as unknown as Record<string, unknown>,
        }),
        apiGenerateVideo({
          className: classNameLabel,
          subjectName: subjectNameLabel,
          lesson: mergedLesson as unknown as Record<string, unknown>,
        }),
      ]);

      const assignRes = assignPacket.result;
      const vidRes = videoPacket.video;

      const nextAssign: Omit<Assignment, 'updatedAt'> = {
        lessonId: lesson.id,
        classId: lesson.classId,
        status: lesson.status === 'published' ? 'published' : 'ready',
        difficulty: assignRes.difficulty,
        remember: assignRes.remember,
        understand: assignRes.understand,
        apply: assignRes.apply,
        think: assignRes.think,
        creativeActivity: assignRes.creativeActivity,
      };
      const nextKey: Omit<AnswerKey, 'updatedAt'> = {
        lessonId: lesson.id,
        answers: assignRes.answers,
        gradingNotes: assignRes.gradingNotes,
      };
      const nextVideo: Omit<VideoContent, 'updatedAt'> = {
        lessonId: lesson.id,
        classId: lesson.classId,
        durationMinutes: vidRes.durationMinutes,
        voiceoverTone: vidRes.voiceoverTone,
        status: lesson.status === 'published' ? 'published' : 'ready',
        scenes: vidRes.scenes,
      };

      await Promise.all([
        saveAssignment(nextAssign),
        saveAnswerKey(nextKey),
        saveVideoContent(nextVideo),
        saveLesson(
          {
            ...mergedLesson,
            classId: lesson.classId,
            subjectId: lesson.subjectId,
            chapterId: lesson.chapterId,
            dayNumber: lesson.dayNumber,
            title: mergedLesson.title,
            status: lesson.status === 'published' ? 'published' : 'ready',
            assignmentStatus: 'ready',
            videoStatus: 'ready',
            versionNumber: nextVersion,
            updatedBy: studentId,
            updatedByName: actorName,
          },
          lesson.id,
          { label: 'Prepared Theory, Practical, Quiz, Video & Assignment', authorId: studentId, authorName: actorName }
        ),
      ]);

      setAssignment(nextAssign);
      setAnswerKey(nextKey);
      setVideo(nextVideo);
      setNotice('Theory, Practical, Quiz, Video Script & Assignment prepared and saved!');
      onProgressUpdated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not prepare lesson content.');
      setNotice(null);
    } finally {
      setPreparing(false);
    }
  };

  const handlePrepareVideoOnly = async () => {
    setPreparing(true);
    setErrorMsg(null);
    setNotice('Writing story-first video script...');
    try {
      const { video: vidRes } = await apiGenerateVideo({
        className: classNameLabel,
        subjectName: subjectNameLabel,
        lesson: lesson as unknown as Record<string, unknown>,
      });
      const nextVideo: Omit<VideoContent, 'updatedAt'> = {
        lessonId: lesson.id,
        classId: lesson.classId,
        durationMinutes: vidRes.durationMinutes,
        voiceoverTone: vidRes.voiceoverTone,
        status: lesson.status === 'published' ? 'published' : 'ready',
        scenes: vidRes.scenes,
      };
      await Promise.all([
        saveVideoContent(nextVideo),
        saveLesson(
          {
            classId: lesson.classId,
            subjectId: lesson.subjectId,
            chapterId: lesson.chapterId,
            dayNumber: lesson.dayNumber,
            title: lesson.title,
            status: lesson.status,
            videoStatus: 'ready',
            versionNumber: lesson.versionNumber || 1,
            updatedBy: studentId,
            updatedByName: actorName,
          },
          lesson.id
        ),
      ]);
      setVideo(nextVideo);
      setNotice('Story-first video script generated and saved!');
      onProgressUpdated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not generate video script.');
      setNotice(null);
    } finally {
      setPreparing(false);
    }
  };

  const handleGenerateChapterPpt = async () => {
    setPreparing(true);
    setErrorMsg(null);
    setNotice('Building chapter-wise PPT with detailed definitions, examples, questions & answer key...');
    try {
      const siblingTopics = chapterLessons
        .map((cl) => `Day ${cl.dayNumber}: ${cl.topicName || cl.title}${cl.subtopic ? ` — ${cl.subtopic}` : ''}`)
        .slice(0, 20);
      const { slides } = await apiGeneratePpt({
        className: classNameLabel,
        subjectName: subjectNameLabel,
        chapterName: lesson.chapterName || lesson.title,
        chapterTopics: siblingTopics,
        mode: 'chapter',
        lesson: lesson as unknown as Record<string, unknown>,
      });
      const nextPpt: Omit<PptContent, 'updatedAt'> = {
        lessonId: lesson.id,
        classId: lesson.classId,
        status: lesson.status === 'published' ? 'published' : 'ready',
        slides,
      };
      await Promise.all([
        savePptContent(nextPpt),
        saveLesson(
          {
            classId: lesson.classId,
            subjectId: lesson.subjectId,
            chapterId: lesson.chapterId,
            dayNumber: lesson.dayNumber,
            title: lesson.title,
            status: lesson.status,
            pptStatus: 'ready',
            versionNumber: lesson.versionNumber || 1,
            updatedBy: studentId,
            updatedByName: actorName,
          },
          lesson.id
        ),
      ]);
      setPpt(nextPpt);
      setSlideIdx(0);
      setNotice(`Chapter PPT ready (${slides.length} branded slides with definitions, examples, Q&A & answer key at end)!`);
      onProgressUpdated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not generate chapter PPT.');
      setNotice(null);
    } finally {
      setPreparing(false);
    }
  };

  const handleUpdateSlideVisual = async (
    targetIdx: number,
    patch: { imageKey?: SlideVisualKey; imageUrl?: string }
  ) => {
    if (!ppt) return;
    const nextSlides = ppt.slides.map((s, idx) => {
      if (idx !== targetIdx) return s;
      const updated = { ...s };
      if (patch.imageKey !== undefined) {
        updated.imageKey = patch.imageKey;
        delete updated.imageUrl;
      }
      if (patch.imageUrl !== undefined) {
        updated.imageUrl = patch.imageUrl;
      }
      return updated;
    });
    const prevPpt = ppt;
    const nextPpt: PptContent = { ...ppt, slides: nextSlides };
    setPpt(nextPpt);
    setShowImagePicker(false);
    try {
      await savePptContent({
        lessonId: ppt.lessonId,
        classId: ppt.classId,
        status: ppt.status,
        slides: nextSlides,
      });
      setNotice('Slide image updated and saved to cloud for all devices!');
    } catch (err) {
      setPpt(prevPpt);
      setErrorMsg(err instanceof Error ? err.message : 'Could not save slide image.');
    }
  };

  const handleUploadCustomSlideImage = (targetIdx: number, file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxW = 440;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const compressed = canvas.toDataURL('image/jpeg', 0.62);
        void handleUpdateSlideVisual(targetIdx, { imageUrl: compressed });
      };
      img.onerror = () => setErrorMsg('Could not read the selected image file.');
      img.src = String(reader.result || '');
    };
    reader.onerror = () => setErrorMsg('Failed to read the selected image file.');
    reader.readAsDataURL(file);
  };

  const handleGeneratePracticalFromTheory = async () => {
    setPreparing(true);
    setErrorMsg(null);
    setNotice('Building hands-on practical lab directly from this lesson’s theory, topics & examples...');
    try {
      const { practicalActivity } = await apiGeneratePractical({
        className: classNameLabel,
        subjectName: subjectNameLabel,
        lesson: lesson as unknown as Record<string, unknown>,
      });
      await saveLesson(
        {
          classId: lesson.classId,
          subjectId: lesson.subjectId,
          chapterId: lesson.chapterId,
          dayNumber: lesson.dayNumber,
          title: lesson.title,
          status: lesson.status,
          practicalActivity,
          versionNumber: (lesson.versionNumber || 1) + 1,
          updatedBy: studentId,
          updatedByName: actorName,
        },
        lesson.id,
        { label: 'Practical Lab from Theory & Examples', authorId: studentId, authorName: actorName }
      );
      setNotice('Hands-on practical lab updated from theory, topics & examples!');
      onProgressUpdated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not generate practical lab.');
      setNotice(null);
    } finally {
      setPreparing(false);
    }
  };

  const handleGenerateTheoryOnly = async () => {
    setPreparing(true);
    setErrorMsg(null);
    setNotice('Generating story-first Theory (with Practical & Quiz) and saving to cloud...');
    try {
      const { lesson: generated } = await apiGenerateLesson({
        className: classNameLabel,
        subjectName: subjectNameLabel,
        syllabusContext,
        chapterName: lesson.chapterName || 'Chapter',
        dayNumber: lesson.dayNumber,
        topicName: lesson.topicName || lesson.title,
        subtopic: lesson.subtopic || lesson.title,
        learningObjective: lesson.learningObjective,
      });
      const mergedLesson = { ...lesson, ...generated };
      const nextVersion = (lesson.versionNumber || 1) + 1;
      await saveLesson(
        {
          ...mergedLesson,
          classId: lesson.classId,
          subjectId: lesson.subjectId,
          chapterId: lesson.chapterId,
          dayNumber: lesson.dayNumber,
          title: mergedLesson.title || lesson.title,
          status: lesson.status === 'published' ? 'published' : 'ready',
          versionNumber: nextVersion,
          updatedBy: studentId,
          updatedByName: actorName,
        },
        lesson.id,
        { label: 'Generated Theory, Practical & Quiz', authorId: studentId, authorName: actorName }
      );
      setNotice('Theory, Practical & Quiz generated and saved to cloud for all devices!');
      onProgressUpdated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not generate theory lesson.');
      setNotice(null);
    } finally {
      setPreparing(false);
    }
  };

  const handleGenerateQuizOnly = async () => {
    setPreparing(true);
    setErrorMsg(null);
    setNotice('Generating 5-question interactive quiz from this lesson and saving to cloud...');
    try {
      const { lesson: generated } = await apiGenerateLesson({
        className: classNameLabel,
        subjectName: subjectNameLabel,
        syllabusContext,
        chapterName: lesson.chapterName || 'Chapter',
        dayNumber: lesson.dayNumber,
        topicName: lesson.topicName || lesson.title,
        subtopic: lesson.subtopic || lesson.title,
        learningObjective: lesson.learningObjective,
      });
      const quizQuestions = Array.isArray(generated.quizQuestions) ? generated.quizQuestions : [];
      if (!quizQuestions.length) {
        throw new Error('Could not generate quiz questions. Please try again.');
      }
      await saveLesson(
        {
          classId: lesson.classId,
          subjectId: lesson.subjectId,
          chapterId: lesson.chapterId,
          dayNumber: lesson.dayNumber,
          title: lesson.title,
          status: lesson.status === 'published' ? 'published' : lesson.status,
          quizQuestions,
          versionNumber: (lesson.versionNumber || 1) + 1,
          updatedBy: studentId,
          updatedByName: actorName,
        },
        lesson.id,
        { label: 'Generated Interactive Quiz', authorId: studentId, authorName: actorName }
      );
      setQuizAnswers({});
      setQuizSubmitted(false);
      setNotice(`Generated ${quizQuestions.length}-question interactive quiz and saved to cloud!`);
      onProgressUpdated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not generate quiz.');
      setNotice(null);
    } finally {
      setPreparing(false);
    }
  };

  const handleGenerateWeeklyWorksheet = async (autoDownload = false) => {
    setPreparing(true);
    setErrorMsg(null);
    const weekNumber = Math.max(1, Math.ceil((lesson.dayNumber || 1) / 2));
    const weekDayStart = (weekNumber - 1) * 2 + 1;
    const weekDayEnd = weekDayStart + 1;
    const pool = chapterLessons.length > 0 ? chapterLessons : [lesson];
    const weekPair = pool.filter((l) => l.dayNumber >= weekDayStart && l.dayNumber <= weekDayEnd);
    const targetLessons = weekPair.length > 0 ? weekPair : pool.slice(0, 2);
    if (!targetLessons.some((l) => l.id === lesson.id)) {
      targetLessons.unshift(lesson);
    }
    const weekLabel = `Week ${weekNumber} · Sunday Assignment`;
    setNotice(`Creating ${weekLabel} (Questions Only: MCQs, Fill in the Blanks, True/False, Match & Short Qs)...`);
    try {
      const { worksheet } = await apiGenerateWeeklyAssignment({
        className: classNameLabel,
        subjectName: subjectNameLabel,
        weekLabel,
        lessons: targetLessons.slice(0, 6) as unknown as Array<Record<string, unknown>>,
      });
      if (isStaff) {
        await saveWeeklyWorksheet({
          lessonId: lesson.id,
          classId: lesson.classId,
          status: lesson.status === 'published' ? 'published' : 'ready',
          worksheet,
        });
        setNotice(`${weekLabel} saved to cloud for all devices — covering ${targetLessons.length} class session${targetLessons.length === 1 ? '' : 's'}!`);
      } else {
        setNotice(`${weekLabel} ready for practice and PDF download!`);
      }
      setWeeklyWorksheet(worksheet);
      if (autoDownload) {
        await downloadWeeklyWorksheetPdf(worksheet, classNameLabel, subjectNameLabel);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not generate Sunday weekly assignment.');
      setNotice(null);
    } finally {
      setPreparing(false);
    }
  };

  const buildPlainScriptText = () => {
    if (!video?.scenes?.length) return '';
    const header = `NATTON SkillX Junior — Day ${lesson.dayNumber}: ${lesson.title}\nClass: ${classNameLabel} | Subject: ${subjectNameLabel}\nDuration: ${video.durationMinutes} min | Tone: ${video.voiceoverTone || 'Warm storyteller'}\n\n`;
    const body = video.scenes
      .map(
        (s) =>
          `Scene ${s.sceneNumber} — ${s.stage} (${s.durationSec}s)\n[Visual]: ${s.visualDescription}\n[On-screen]: ${s.onScreenText}\n[Narration]: ${s.narration}\n`
      )
      .join('\n');
    return header + body;
  };

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(buildPlainScriptText());
      setCopiedScript(true);
      setTimeout(() => setCopiedScript(false), 2000);
    } catch {
      setErrorMsg('Could not copy script. Try downloading it as TXT instead.');
    }
  };

  const handleDownloadScriptTxt = () => {
    const blob = new Blob([buildPlainScriptText()], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Day_${lesson.dayNumber}_Video_Script.txt`.replace(/[^a-zA-Z0-9._-]/g, '_');
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleSubmitQuiz = async () => {
    const questions = lesson.quizQuestions || [];
    if (!questions.length) return;
    const correctCount = questions.reduce(
      (sum, q) => sum + (quizAnswers[q.id] === q.correctIndex ? 1 : 0),
      0
    );
    const pctScore = Math.round((correctCount / questions.length) * 100);
    setQuizSubmitted(true);
    await markProgress(
      { score: pctScore },
      `Quiz saved! You scored ${correctCount} / ${questions.length} (${pctScore}%).`
    );
  };

  const runDownload = async (label: string, fn: () => Promise<void>) => {
    setDownloading(label);
    setErrorMsg(null);
    try {
      await fn();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Download failed.');
    } finally {
      setDownloading(null);
    }
  };

  const currentSlide = ppt?.slides?.[slideIdx];
  const isComplete = progress?.theoryCompleted && progress?.assignmentSubmitted;

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-[#0B1B4A] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Lessons
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {isStaff && onOpenEditor && (
            <button
              onClick={onOpenEditor}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-[#0B1B4A] hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#0284C7]" />
              Edit / AI Studio
            </button>
          )}
          <button
            onClick={() => void markProgress({ bookmarked: !progress?.bookmarked }, progress?.bookmarked ? 'Removed bookmark.' : 'Lesson bookmarked.')}
            disabled={saving}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              progress?.bookmarked
                ? 'bg-amber-50 border-amber-300 text-amber-800'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" fill={progress?.bookmarked ? 'currentColor' : 'none'} />
            {progress?.bookmarked ? 'Bookmarked' : 'Bookmark'}
          </button>
          <button
            onClick={() => void runDownload('zip', () => downloadLessonZip({
              lesson,
              className: classNameLabel,
              subjectName: subjectNameLabel,
              ppt,
              assignment,
              answerKey: isStaff ? answerKey : null,
              video,
              includeQuizAnswers: isStaff,
            }))}
            disabled={Boolean(downloading)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#0B1B4A] text-white rounded-lg hover:bg-[#132866] transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            {downloading === 'zip' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileArchive className="w-3.5 h-3.5" />}
            Download Complete ZIP
          </button>
        </div>
      </div>

      {/* Lesson Header Card */}
      <div className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden">
        <div className="h-1 w-full flex">
          <div className="flex-1 bg-[#0B1B4A]" />
          <div className="flex-1 bg-[#00A8E8]" />
          <div className="flex-1 bg-[#F15A29]" />
          <div className="flex-1 bg-[#7CB518]" />
          <div className="flex-1 bg-[#FBB03B]" />
        </div>
        <div className="p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-2">
          <span className="font-mono font-semibold text-[#0284C7] tabular-nums">
            Day {lesson.dayNumber} · {getLessonWeekendLabel(lesson)}
          </span>
          <span aria-hidden="true">·</span>
          <span>{classNameLabel}</span>
          <span aria-hidden="true">·</span>
          <span>{subjectNameLabel}</span>
          {lesson.chapterName && (
            <>
              <span aria-hidden="true">·</span>
              <span>{lesson.chapterName}</span>
            </>
          )}
          {lesson.scheduledDate && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[#0B1B4A] tabular-nums">{lesson.scheduledDate}</span>
            </>
          )}
        </div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1B4A] tracking-tight mb-3">
          {lesson.title}
        </h1>
        {lesson.learningObjective && (
          <p className="text-sm text-slate-600 leading-relaxed max-w-3xl">
            <strong className="text-[#0B1B4A] font-semibold">Learning Objective:</strong>{' '}
            {lesson.learningObjective}
          </p>
        )}

        {/* Unified View Toggle + Section Tabs */}
        <div className="mt-6 pt-5 border-t border-slate-100 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {[
                { id: 'all', label: 'All-in-One Page', icon: Layers },
                { id: 'theory', label: 'Theory', icon: BookOpen },
                { id: 'practical', label: 'Practical', icon: FlaskConical },
                { id: 'quiz', label: lesson.quizQuestions?.length ? `Quiz (${lesson.quizQuestions.length})` : 'Quiz', icon: ListChecks },
                { id: 'assignment', label: 'Assignment', icon: ClipboardCheck },
                { id: 'ppt', label: ppt ? `PPT (${ppt.slides.length})` : 'PPT', icon: Presentation },
                { id: 'video', label: 'Video', icon: Video },
              ].map((item) => (
                <button
                  key={item.id}
                  onClick={() => {
                    const next = item.id as LessonViewerTab;
                    setTab(next);
                    onTabChange?.(next);
                    if (next === 'ppt' && ppt && !progress?.pptViewed) {
                      void markProgress({ pptViewed: true });
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    tab === item.id
                      ? 'bg-[#0B1B4A] text-white shadow-sm'
                      : 'text-slate-600 hover:text-[#0B1B4A]'
                  }`}
                >
                  <item.icon className="w-3.5 h-3.5" />
                  {item.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-3 text-xs text-slate-500">
              <span className={progress?.theoryCompleted ? 'text-emerald-700 font-medium' : ''}>
                Theory {progress?.theoryCompleted ? '✓' : '○'}
              </span>
              {typeof progress?.score === 'number' && (
                <span className="text-[#0284C7] font-medium tabular-nums">
                  Quiz {progress.score}%
                </span>
              )}
              <span className={progress?.assignmentSubmitted ? 'text-emerald-700 font-medium' : ''}>
                Assignment {progress?.assignmentSubmitted ? '✓' : '○'}
              </span>
            </div>
          </div>

          {tab === 'all' && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-2 text-xs text-slate-600">
              <span className="font-semibold text-[#0B1B4A]">Jump to:</span>
              <button type="button" onClick={() => scrollToSection('section-theory')} className="hover:text-[#0284C7] underline-offset-2 hover:underline cursor-pointer">
                01 Theory
              </button>
              <button type="button" onClick={() => scrollToSection('section-practical')} className="hover:text-[#0284C7] underline-offset-2 hover:underline cursor-pointer">
                02 Practical
              </button>
              <button type="button" onClick={() => scrollToSection('section-quiz')} className="hover:text-[#0284C7] underline-offset-2 hover:underline cursor-pointer">
                03 Quiz
              </button>
              <button type="button" onClick={() => scrollToSection('section-ppt')} className="hover:text-[#0284C7] underline-offset-2 hover:underline cursor-pointer">
                04 PPT Slides
              </button>
              <button type="button" onClick={() => scrollToSection('section-video')} className="hover:text-[#0284C7] underline-offset-2 hover:underline cursor-pointer">
                05 Video Script
              </button>
              <button type="button" onClick={() => scrollToSection('section-assignment')} className="hover:text-[#0284C7] underline-offset-2 hover:underline cursor-pointer">
                06 Assignment
              </button>
              {isStaff && (
                <button type="button" onClick={() => scrollToSection('section-admin-details')} className="text-[#F15A29] font-medium hover:underline cursor-pointer">
                  07 Answer Key &amp; Admin Details
                </button>
              )}
            </div>
          )}

          {isStaff && tab === 'all' && (
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 pt-2 text-[11px]">
              {[
                { label: 'Theory', ready: Boolean(lesson.hook || lesson.detailedExplanation) },
                { label: 'Practical', ready: Boolean(lesson.practicalActivity) },
                { label: 'Quiz', ready: Boolean(lesson.quizQuestions?.length), extra: lesson.quizQuestions?.length ? `${lesson.quizQuestions.length} Qs` : undefined },
                { label: 'Assignment', ready: Boolean(assignment) },
                { label: 'PPT Deck', ready: Boolean(ppt?.slides?.length), extra: ppt?.slides?.length ? `${ppt.slides.length} slides` : undefined },
                { label: 'Video Script', ready: Boolean(video?.scenes?.length), extra: video?.scenes?.length ? `${video.scenes.length} scenes` : undefined },
                { label: 'Answer Key', ready: Boolean(answerKey?.answers?.length), extra: answerKey?.answers?.length ? `${answerKey.answers.length} keys` : undefined },
              ].map((s) => (
                <div
                  key={s.label}
                  className={`px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-1 ${
                    s.ready
                      ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                      : 'bg-slate-50 border-slate-200 text-slate-500'
                  }`}
                >
                  <span className="font-medium truncate">{s.label}</span>
                  <span className="font-mono tabular-nums shrink-0">{s.ready ? (s.extra || '✓') : '—'}</span>
                </div>
              ))}
            </div>
          )}
        </div>
        </div>
      </div>

      {notice && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm px-4 py-3 rounded-lg">
          {notice}
        </div>
      )}
      {errorMsg && (
        <div className="bg-red-50 border border-red-200 text-red-800 text-sm px-4 py-3 rounded-lg">
          {errorMsg}
        </div>
      )}

      {/* SECTION 01: THEORY */}
      {(tab === 'all' || tab === 'theory') && (
        <div id="section-theory" className="space-y-6 scroll-mt-24">
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div className="flex items-center gap-3">
              <div className="h-6 w-1.5 rounded-full bg-[#0B1B4A]" />
              <h2 className="font-display text-lg font-bold text-[#0B1B4A]">
                {tab === 'all' ? '01 · Story-First Theory Lesson' : 'Story-First Theory Lesson'}
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {isStaff && (
                <button
                  onClick={() => void handleGenerateTheoryOnly()}
                  disabled={preparing}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#0B1B4A] text-white rounded-lg hover:bg-[#132866] cursor-pointer disabled:opacity-60"
                >
                  {preparing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  {lesson.hook || lesson.detailedExplanation ? 'Regenerate Theory' : 'Generate Theory'}
                </button>
              )}
              {(lesson.hook || lesson.detailedExplanation) && (
                <button
                  onClick={() => void runDownload('theory-pdf', () => downloadTheoryPdf(lesson, classNameLabel, subjectNameLabel))}
                  disabled={Boolean(downloading)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-slate-200 text-[#0B1B4A] rounded-lg hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-60"
                >
                  {downloading === 'theory-pdf' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                  Download Theory PDF
                </button>
              )}
            </div>
          </div>
          {/* Sunday Pre-Class Reading Banner */}
          {isSundayLesson(lesson) && (() => {
            const preRead = buildSundayPreRead(lesson);
            return (
              <div className="bg-sky-50/80 border border-sky-200 rounded-2xl overflow-hidden">
                <div className="h-1 w-full bg-[#00A8E8]" />
                <div className="p-5 sm:p-6 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#0284C7]">
                    <BookOpen className="w-4 h-4" />
                    Before Coming to Sunday’s Class (4:00 PM – 6:00 PM)
                  </div>
                  <p className="text-sm font-semibold text-[#0B1B4A]">
                    Please go through this topic ({preRead.topicLabel}) before joining class on Sunday!
                  </p>
                  {preRead.keyTerms.length > 0 && (
                    <p className="text-xs text-slate-700">
                      <strong className="text-[#0B1B4A]">Key words to notice:</strong> {preRead.keyTerms.join(', ')}
                    </p>
                  )}
                  <ul className="list-disc pl-5 text-xs text-slate-700 space-y-1">
                    {preRead.prepQuestions.map((q, i) => (
                      <li key={i}>{q}</li>
                    ))}
                  </ul>
                </div>
              </div>
            );
          })()}

          {!lesson.hook && !lesson.detailedExplanation ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-4">
              <BookOpen className="w-8 h-8 text-slate-400 mx-auto" />
              <div>
                <h3 className="font-display text-lg font-bold text-[#0B1B4A]">
                  Theory not prepared for Day {lesson.dayNumber} yet
                </h3>
                <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
                  {isStaff
                    ? 'Generate story-first Theory alone or prepare Theory, Practical, Quiz & Assignment together in one click.'
                    : 'Your teacher is preparing today’s lesson. Please check back shortly.'}
                </p>
              </div>
              {isStaff && (
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    onClick={() => void handleGenerateTheoryOnly()}
                    disabled={preparing}
                    className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0284C7] text-white text-sm font-semibold rounded-lg hover:bg-sky-700 cursor-pointer disabled:opacity-60"
                  >
                    {preparing ? <Loader2 className="w-4 h-4 animate-spin" /> : <BookOpen className="w-4 h-4" />}
                    {preparing ? 'Generating Theory...' : 'Generate Theory'}
                  </button>
                  <button
                    onClick={() => void handlePrepareBundle()}
                    disabled={preparing}
                    className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0B1B4A] text-white text-sm font-semibold rounded-lg hover:bg-[#132866] cursor-pointer disabled:opacity-60"
                  >
                    {preparing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                    {preparing ? 'Preparing Lesson Bundle...' : 'Prepare Theory, Practical, Quiz & Assignment'}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
          <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-8">
            {/* Step 1: Hook */}
            {lesson.hook && (
              <section>
                <div className="text-xs font-semibold text-[#F15A29] mb-1.5">
                  01 · Why are we learning this? (Real-Life Hook)
                </div>
                <p className="text-lg font-medium text-[#0B1B4A] leading-relaxed">
                  {lesson.hook}
                </p>
              </section>
            )}

            {/* Step 2: Story */}
            {lesson.story && (
              <section className="pt-6 border-t border-slate-100">
                <div className="text-xs font-semibold text-[#0284C7] mb-1.5">
                  02 · Story & Situation
                </div>
                <p className="text-base text-slate-700 leading-relaxed max-w-3xl">
                  {lesson.story}
                </p>
              </section>
            )}

            {/* Step 3: Thinking Question */}
            {lesson.thinkingQuestion && (
              <section className="bg-[#F0F9FF] border border-[#BAE6FD] rounded-xl p-5 flex items-start gap-3">
                <HelpCircle className="w-5 h-5 text-[#0284C7] shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-semibold text-[#0284C7] mb-1">03 · Let’s Think</div>
                  <p className="text-base font-semibold text-[#0B1B4A] leading-relaxed">
                    {lesson.thinkingQuestion}
                  </p>
                </div>
              </section>
            )}

            {/* Step 4: Concept Intro + Step 5: Definition */}
            {(lesson.conceptIntro || lesson.definition) && (
              <section className="pt-6 border-t border-slate-100 space-y-4">
                {lesson.conceptIntro && (
                  <div>
                    <div className="text-xs font-semibold text-[#65A30D] mb-1.5">
                      04 · Connect to the Concept
                    </div>
                    <p className="text-base text-slate-700 leading-relaxed max-w-3xl">
                      {lesson.conceptIntro}
                    </p>
                  </div>
                )}
                {lesson.definition && (
                  <div className="bg-[#0B1B4A] text-white rounded-xl p-6">
                    <div className="text-xs font-medium text-sky-300 mb-1.5">
                      05 · Simple Definition
                    </div>
                    <p className="font-display text-lg sm:text-xl font-semibold leading-relaxed">
                      {lesson.definition}
                    </p>
                  </div>
                )}
              </section>
            )}

            {/* Step 6: Detailed Explanation + Let's Make It Simpler */}
            {lesson.detailedExplanation && (
              <section className="pt-6 border-t border-slate-100 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs font-semibold text-[#0B1B4A]">
                    06 · Explanation
                  </div>
                  {lesson.simplerExplanation && (
                    <button
                      onClick={() => setShowSimpler((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-amber-50 border border-amber-200 text-amber-900 rounded-lg hover:bg-amber-100 transition-colors cursor-pointer"
                    >
                      <Lightbulb className="w-3.5 h-3.5" />
                      {showSimpler ? 'Hide Simpler View' : "Let's Make It Simpler"}
                    </button>
                  )}
                </div>
                <p className="text-base text-slate-700 leading-relaxed whitespace-pre-line max-w-3xl">
                  {lesson.detailedExplanation}
                </p>
                {showSimpler && lesson.simplerExplanation && (
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-5">
                    <div className="text-xs font-semibold text-amber-900 mb-1">
                      Simpler Everyday Explanation
                    </div>
                    <p className="text-sm text-amber-950 leading-relaxed">
                      {lesson.simplerExplanation}
                    </p>
                  </div>
                )}
              </section>
            )}

            {/* Key Features */}
            {lesson.keyFeatures && lesson.keyFeatures.length > 0 && (
              <section className="pt-6 border-t border-slate-100">
                <div className="text-xs font-semibold text-[#0B1B4A] mb-4">07 · Key Features</div>
                <div className="grid sm:grid-cols-2 gap-4">
                  {lesson.keyFeatures.map((f, i) => (
                    <div key={i} className="p-4 bg-[#F8FAFC] border border-slate-200 rounded-xl">
                      <h3 className="font-display font-bold text-[#0B1B4A] text-sm mb-1">{f.title}</h3>
                      <p className="text-sm text-slate-600 leading-relaxed">{f.description}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Real-Life Examples */}
            {lesson.examples && lesson.examples.length > 0 && (
              <section className="pt-6 border-t border-slate-100">
                <div className="text-xs font-semibold text-[#0284C7] mb-4">08 · Real-Life Examples</div>
                <div className="grid sm:grid-cols-2 gap-4">
                  {lesson.examples.map((ex, i) => (
                    <div key={i} className="p-4 border border-slate-200 rounded-xl">
                      <div className="font-mono text-xs text-slate-400 tabular-nums mb-1">0{i + 1}</div>
                      <h3 className="font-display font-bold text-[#0B1B4A] text-sm mb-1">{ex.title}</h3>
                      <p className="text-sm text-slate-600 leading-relaxed">{ex.description}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Analogy */}
            {lesson.analogy && (
              <section className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-5">
                <div className="text-xs font-semibold text-emerald-800 mb-1.5">09 · Everyday Analogy</div>
                <p className="text-sm sm:text-base text-slate-800 leading-relaxed">{lesson.analogy}</p>
              </section>
            )}

            {/* Applications */}
            {lesson.applications && lesson.applications.length > 0 && (
              <section className="pt-6 border-t border-slate-100">
                <div className="text-xs font-semibold text-[#0B1B4A] mb-3">10 · Real-World Applications</div>
                <ul className="space-y-2 text-sm text-slate-700">
                  {lesson.applications.map((item, i) => (
                    <li key={i} className="flex items-start gap-2.5">
                      <CheckCircle2 className="w-4 h-4 text-[#65A30D] shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* Misconceptions */}
            {lesson.misconceptions && lesson.misconceptions.length > 0 && (
              <section className="pt-6 border-t border-slate-100">
                <div className="text-xs font-semibold text-[#F15A29] mb-4">11 · Common Misconceptions</div>
                <div className="space-y-3">
                  {lesson.misconceptions.map((m, i) => (
                    <div key={i} className="grid sm:grid-cols-2 border border-slate-200 rounded-xl overflow-hidden text-sm">
                      <div className="p-4 bg-red-50/60">
                        <div className="text-xs font-semibold text-red-700 mb-1">What students may think</div>
                        <p className="text-slate-700">{m.myth}</p>
                      </div>
                      <div className="p-4 bg-emerald-50/60 border-t sm:border-t-0 sm:border-l border-slate-200">
                        <div className="text-xs font-semibold text-emerald-700 mb-1">Correct understanding</div>
                        <p className="text-slate-800">{m.truth}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Key Terms */}
            {lesson.keyTerms && lesson.keyTerms.length > 0 && (
              <section className="pt-6 border-t border-slate-100">
                <div className="text-xs font-semibold text-[#0B1B4A] mb-3">12 · Key Terms</div>
                <dl className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                  {lesson.keyTerms.map((t, i) => (
                    <div key={i} className="p-4 grid sm:grid-cols-4 gap-2 text-sm">
                      <dt className="font-semibold text-[#0B1B4A]">{t.term}</dt>
                      <dd className="sm:col-span-3 text-slate-600">{t.definition}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}

            {/* Recap + Think About It */}
            {lesson.recap && lesson.recap.length > 0 && (
              <section className="pt-6 border-t border-slate-100">
                <div className="text-xs font-semibold text-[#0284C7] mb-3">13 · What Did We Learn Today?</div>
                <ol className="space-y-2 text-sm text-slate-700">
                  {lesson.recap.map((point, i) => (
                    <li key={i} className="flex items-start gap-3">
                      <span className="font-mono text-xs text-[#0284C7] tabular-nums mt-0.5">{i + 1}.</span>
                      <span>{point}</span>
                    </li>
                  ))}
                </ol>
              </section>
            )}

            {lesson.thinkAboutIt && lesson.thinkAboutIt.length > 0 && (
              <section className="pt-6 border-t border-slate-100">
                <div className="text-xs font-semibold text-[#D97706] mb-3">Think About It</div>
                <ul className="space-y-2 text-sm text-slate-700 list-disc pl-5">
                  {lesson.thinkAboutIt.map((q, i) => (
                    <li key={i}>{q}</li>
                  ))}
                </ul>
              </section>
            )}

            {/* Mark Theory Complete */}
            <div className="pt-6 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-sm font-semibold text-[#0B1B4A]">
                  {progress?.theoryCompleted ? 'Theory completed ✓' : 'Finished reading today’s lesson?'}
                </div>
                <p className="text-xs text-slate-500">
                  Progress saves immediately across all your devices.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  onClick={() => void markProgress({ theoryCompleted: true }, 'Theory marked complete!')}
                  disabled={saving || progress?.theoryCompleted}
                  className="px-5 py-2.5 bg-[#0B1B4A] text-white text-sm font-medium rounded-lg hover:bg-[#132866] transition-colors cursor-pointer disabled:opacity-60"
                >
                  {progress?.theoryCompleted ? 'Completed' : saving ? 'Saving...' : 'Mark Theory Complete'}
                </button>
                <button
                  onClick={() => handleOpenTab(lesson.practicalActivity ? 'practical' : 'assignment')}
                  className="px-4 py-2.5 border border-slate-300 text-[#0B1B4A] text-sm font-medium rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  {lesson.practicalActivity ? 'Next: Practical Lab' : 'Open Assignment'}
                </button>
              </div>
            </div>
          </div>

          {/* Saturday Homework + Next Sunday Pre-Read Preview */}
          {isSaturdayLesson(lesson) && (() => {
            const homeworkItems = buildSaturdayHomework(lesson);
            const pool = allSubjectLessons.length > 0 ? allSubjectLessons : chapterLessons;
            const upcomingSunday = findPairedSundayLesson(lesson, pool);
            const sundayPrep = upcomingSunday && upcomingSunday.id !== lesson.id ? buildSundayPreRead(upcomingSunday) : null;
            return (
              <div className="grid md:grid-cols-2 gap-5">
                <div className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden">
                  <div className="h-1 w-full bg-[#F15A29]" />
                  <div className="p-5 sm:p-6 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#F15A29]">
                      <CalendarCheck2 className="w-4 h-4" />
                      Saturday Homework (Based on Today’s Class)
                    </div>
                    <h3 className="font-display font-bold text-[#0B1B4A]">Take-Home Practice</h3>
                    <ul className="space-y-2 text-sm text-slate-700">
                      {homeworkItems.map((hw, i) => (
                        <li key={hw.id} className="flex items-start gap-2.5">
                          <span className="font-mono text-xs font-bold text-[#F15A29] mt-0.5 tabular-nums">
                            {i + 1}.
                          </span>
                          <span>
                            <strong className="text-[#0B1B4A]">{hw.label}:</strong> {hw.detail}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {sundayPrep && (
                  <div className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden flex flex-col justify-between">
                    <div className="h-1 w-full bg-[#00A8E8]" />
                    <div className="p-5 sm:p-6 space-y-3 flex-1 flex flex-col justify-between">
                      <div className="space-y-2.5">
                        <div className="flex items-center gap-2 text-xs font-semibold text-[#0284C7]">
                          <BookOpen className="w-4 h-4" />
                          Upcoming Sunday Topic — Go Through Before Class
                        </div>
                        <h3 className="font-display font-bold text-[#0B1B4A]">
                          Day {sundayPrep.lesson.dayNumber}: {sundayPrep.topicLabel}
                        </h3>
                        <p className="text-sm text-slate-700 leading-relaxed">{sundayPrep.teaser}</p>
                        {sundayPrep.keyTerms.length > 0 && (
                          <p className="text-xs text-slate-600">
                            <strong className="text-[#0B1B4A]">Key words:</strong> {sundayPrep.keyTerms.join(', ')}
                          </p>
                        )}
                        <p className="text-xs text-slate-600">
                          <strong className="text-[#0B1B4A]">Think before Sunday:</strong> {sundayPrep.prepQuestions[0]}
                        </p>
                      </div>
                      {onSelectLesson && (
                        <button
                          onClick={() => onSelectLesson(sundayPrep.lesson.id, 'all')}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0284C7] hover:underline self-start pt-2 cursor-pointer"
                        >
                          Open Sunday’s Pre-Read Topic
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}
            </>
          )}
        </div>
      )}

      {/* SECTION 02: PRACTICAL */}
      {(tab === 'all' || tab === 'practical') && (
        <div id="section-practical" className="space-y-5 scroll-mt-24">
          <div className={`flex flex-wrap items-center justify-between gap-3 pt-4 ${tab === 'all' ? 'border-t border-slate-200/80' : ''}`}>
            <div className="flex items-center gap-3">
              <div className="h-6 w-1.5 rounded-full bg-[#00A8E8]" />
              <h2 className="font-display text-lg font-bold text-[#0B1B4A]">
                {tab === 'all' ? '02 · Hands-On Practical Lab' : 'Hands-On Practical Lab'}
              </h2>
            </div>
            {isStaff && (
              <button
                onClick={() => void handleGeneratePracticalFromTheory()}
                disabled={preparing}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#0284C7] text-white rounded-lg hover:bg-sky-700 cursor-pointer disabled:opacity-60"
              >
                {preparing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FlaskConical className="w-3.5 h-3.5" />}
                {lesson.practicalActivity ? 'Regenerate Practical' : 'Generate Practical'}
              </button>
            )}
          </div>
          {!lesson.practicalActivity ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-4">
              <FlaskConical className="w-8 h-8 text-slate-400 mx-auto" />
              <div>
                <h3 className="font-display font-bold text-[#0B1B4A]">Practical activity not prepared yet</h3>
                <p className="text-sm text-slate-500 mt-1">
                  {isStaff
                    ? 'Generate a hands-on practical lab directly from this lesson’s theory, topics & examples.'
                    : 'Your teacher will publish the hands-on activity for this day soon.'}
                </p>
              </div>
              {isStaff && (
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    onClick={() => void handleGeneratePracticalFromTheory()}
                    disabled={preparing}
                    className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0284C7] text-white text-sm font-semibold rounded-lg hover:bg-sky-700 cursor-pointer disabled:opacity-60"
                  >
                    {preparing ? <Loader2 className="w-4 h-4 animate-spin" /> : <FlaskConical className="w-4 h-4" />}
                    {preparing ? 'Building Practical...' : 'Generate Practical from Theory'}
                  </button>
                  <button
                    onClick={() => void handlePrepareBundle()}
                    disabled={preparing}
                    className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0B1B4A] text-white text-sm font-semibold rounded-lg hover:bg-[#132866] cursor-pointer disabled:opacity-60"
                  >
                    {preparing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                    {preparing ? 'Preparing...' : 'Prepare Theory, Practical & Quiz'}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100">
                <div>
                  <div className="text-xs font-semibold text-[#0284C7] mb-1">
                    Hands-On Practical Lab · {lesson.practicalActivity.durationMinutes} min
                  </div>
                  <h2 className="font-display text-2xl font-bold text-[#0B1B4A]">
                    {lesson.practicalActivity.title}
                  </h2>
                  <p className="text-sm text-slate-600 mt-2 max-w-2xl">
                    <strong className="text-[#0B1B4A]">Goal:</strong> {lesson.practicalActivity.objective}
                  </p>
                </div>
                {isStaff && (
                  <button
                    onClick={() => void handleGeneratePracticalFromTheory()}
                    disabled={preparing}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-sky-50 border border-sky-200 text-[#0284C7] rounded-lg hover:bg-sky-100 cursor-pointer disabled:opacity-60"
                  >
                    {preparing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    Regenerate from Theory & Examples
                  </button>
                )}
              </div>

              {lesson.practicalActivity.materials?.length > 0 && (
                <section className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-5">
                  <h3 className="text-xs font-semibold text-[#0B1B4A] mb-3">Materials Needed</h3>
                  <ul className="grid sm:grid-cols-2 gap-2 text-sm text-slate-700 list-disc pl-5">
                    {lesson.practicalActivity.materials.map((m, i) => (
                      <li key={i}>{m}</li>
                    ))}
                  </ul>
                </section>
              )}

              <section className="space-y-3">
                <h3 className="font-display text-base font-bold text-[#0B1B4A]">Step-by-Step Instructions</h3>
                <ol className="space-y-3">
                  {lesson.practicalActivity.steps.map((step, i) => (
                    <li key={i} className="flex items-start gap-3 p-4 border border-slate-200 rounded-xl text-sm text-slate-700">
                      <span className="font-mono text-xs font-semibold text-white bg-[#0B1B4A] w-6 h-6 rounded-full flex items-center justify-center shrink-0 tabular-nums">
                        {i + 1}
                      </span>
                      <span className="leading-relaxed pt-0.5">{step}</span>
                    </li>
                  ))}
                </ol>
              </section>

              <section className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-5">
                <div className="text-xs font-semibold text-emerald-800 mb-1">Expected Outcome</div>
                <p className="text-sm text-slate-800 leading-relaxed">
                  {lesson.practicalActivity.expectedOutcome}
                </p>
              </section>

              <div className="pt-4 border-t border-slate-100 flex justify-end">
                <button
                  onClick={() => handleOpenTab('quiz')}
                  className="px-5 py-2.5 bg-[#0B1B4A] text-white text-sm font-medium rounded-lg hover:bg-[#132866] cursor-pointer"
                >
                  Next: Quick Quiz
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SECTION 03: QUIZ */}
      {(tab === 'all' || tab === 'quiz') && (
        <div id="section-quiz" className="space-y-5 scroll-mt-24">
          <div className={`flex flex-wrap items-center justify-between gap-3 pt-4 ${tab === 'all' ? 'border-t border-slate-200/80' : ''}`}>
            <div className="flex items-center gap-3">
              <div className="h-6 w-1.5 rounded-full bg-[#FBB03B]" />
              <h2 className="font-display text-lg font-bold text-[#0B1B4A]">
                {tab === 'all' ? '03 · Quick Quiz' : 'Quick Quiz'}
              </h2>
            </div>
            {isStaff && (
              <button
                onClick={() => void handleGenerateQuizOnly()}
                disabled={preparing}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#F15A29] text-white rounded-lg hover:bg-[#d94d20] cursor-pointer disabled:opacity-60"
              >
                {preparing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ListChecks className="w-3.5 h-3.5" />}
                {lesson.quizQuestions?.length ? 'Regenerate Quiz' : 'Generate Quiz'}
              </button>
            )}
          </div>
          {!lesson.quizQuestions?.length ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-4">
              <ListChecks className="w-8 h-8 text-slate-400 mx-auto" />
              <div>
                <h3 className="font-display font-bold text-[#0B1B4A]">Quiz not prepared yet</h3>
                <p className="text-sm text-slate-500 mt-1">
                  {isStaff
                    ? 'Generate a 5-question interactive MCQ quiz based on today’s topic and examples.'
                    : 'Your teacher will publish the quiz for this lesson soon.'}
                </p>
              </div>
              {isStaff && (
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    onClick={() => void handleGenerateQuizOnly()}
                    disabled={preparing}
                    className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#F15A29] text-white text-sm font-semibold rounded-lg hover:bg-[#d94d20] cursor-pointer disabled:opacity-60"
                  >
                    {preparing ? <Loader2 className="w-4 h-4 animate-spin" /> : <ListChecks className="w-4 h-4" />}
                    {preparing ? 'Generating Quiz...' : 'Generate Quiz'}
                  </button>
                  <button
                    onClick={() => void handlePrepareBundle()}
                    disabled={preparing}
                    className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0B1B4A] text-white text-sm font-semibold rounded-lg hover:bg-[#132866] cursor-pointer disabled:opacity-60"
                  >
                    {preparing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                    {preparing ? 'Preparing...' : 'Prepare Theory, Practical & Quiz'}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
                <div>
                  <div className="text-xs font-semibold text-[#0284C7] mb-1">
                    Day {lesson.dayNumber} Knowledge Check
                  </div>
                  <h2 className="font-display text-2xl font-bold text-[#0B1B4A]">Quick Quiz</h2>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => void runDownload('quiz-q-pdf', () => downloadQuizPdf(lesson, classNameLabel, subjectNameLabel, false))}
                    disabled={Boolean(downloading)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 text-[#0B1B4A] rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-60"
                  >
                    {downloading === 'quiz-q-pdf' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                    Quiz Questions PDF
                  </button>
                  {isStaff && (
                    <button
                      onClick={() => void runDownload('quiz-qa-pdf', () => downloadQuizPdf(lesson, classNameLabel, subjectNameLabel, true))}
                      disabled={Boolean(downloading)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#0B1B4A] text-white rounded-lg hover:bg-[#132866] cursor-pointer disabled:opacity-60"
                    >
                      {downloading === 'quiz-qa-pdf' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                      Quiz + Answers PDF
                    </button>
                  )}
                  {typeof progress?.score === 'number' && (
                    <div className="text-right pl-2">
                      <div className="text-[11px] text-slate-500">Best Score</div>
                      <div className="font-display text-lg font-bold text-emerald-700 tabular-nums leading-tight">
                        {progress.score}%
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-6">
                {lesson.quizQuestions.map((q, qIdx) => {
                  const picked = quizAnswers[q.id];
                  const isCorrect = picked === q.correctIndex;
                  return (
                    <div key={q.id} className="p-5 bg-[#F8FAFC] border border-slate-200 rounded-xl space-y-3">
                      <div className="text-sm font-semibold text-[#0B1B4A]">
                        <span className="font-mono text-xs text-[#0284C7] mr-2 tabular-nums">Q{qIdx + 1}.</span>
                        {q.question}
                      </div>
                      <div className="grid sm:grid-cols-2 gap-2.5">
                        {q.options.map((opt, optIdx) => {
                          const selected = picked === optIdx;
                          let style = 'bg-white border-slate-200 text-slate-700 hover:border-[#0284C7]';
                          if (quizSubmitted) {
                            if (optIdx === q.correctIndex) {
                              style = 'bg-emerald-50 border-emerald-400 text-emerald-900 font-medium';
                            } else if (selected && optIdx !== q.correctIndex) {
                              style = 'bg-red-50 border-red-300 text-red-900';
                            }
                          } else if (selected) {
                            style = 'bg-[#0B1B4A] border-[#0B1B4A] text-white font-medium';
                          }
                          return (
                            <button
                              key={optIdx}
                              type="button"
                              onClick={() => {
                                if (!quizSubmitted) {
                                  setQuizAnswers((prev) => ({ ...prev, [q.id]: optIdx }));
                                }
                              }}
                              className={`text-left px-3.5 py-2.5 text-sm border rounded-lg transition-colors cursor-pointer ${style}`}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                      {quizSubmitted && (
                        <div className={`text-xs px-3 py-2 rounded-lg ${isCorrect ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-900'}`}>
                          {isCorrect ? 'Correct! ' : 'Review: '}
                          {q.explanation}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4">
                <p className="text-xs text-slate-500">
                  {Object.keys(quizAnswers).length} of {lesson.quizQuestions.length} answered · Score saves to your cloud account.
                </p>
                <div className="flex items-center gap-3">
                  {quizSubmitted ? (
                    <>
                      <button
                        onClick={() => {
                          setQuizAnswers({});
                          setQuizSubmitted(false);
                        }}
                        className="px-4 py-2 text-sm font-medium border border-slate-300 text-[#0B1B4A] rounded-lg hover:bg-slate-50 cursor-pointer"
                      >
                        Retry Quiz
                      </button>
                      <button
                        onClick={() => handleOpenTab('assignment')}
                        className="px-5 py-2 bg-[#0B1B4A] text-white text-sm font-medium rounded-lg hover:bg-[#132866] cursor-pointer"
                      >
                        Next: Assignment
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={() => void handleSubmitQuiz()}
                      disabled={saving || Object.keys(quizAnswers).length < lesson.quizQuestions.length}
                      className="px-5 py-2.5 bg-[#0B1B4A] text-white text-sm font-semibold rounded-lg hover:bg-[#132866] cursor-pointer disabled:opacity-50"
                    >
                      {saving ? 'Saving Score...' : 'Check Answers & Save Score'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SECTION 04: PPT SLIDE DECK */}
      {(tab === 'all' || tab === 'ppt') && (
        <div id="section-ppt" className="space-y-5 scroll-mt-24">
          {tab === 'all' && (
            <div className="flex items-center gap-3 pt-4 border-t border-slate-200/80">
              <div className="h-6 w-1.5 rounded-full bg-[#00A8E8]" />
              <h2 className="font-display text-lg font-bold text-[#0B1B4A]">
                04 · Branded Chapter PPT Slides
              </h2>
            </div>
          )}
          {loadingAssets ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-sm text-slate-500">
              Loading presentation slides...
            </div>
          ) : !ppt?.slides?.length ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-4">
              <img
                src="/assets/aistudio/skillx_junior_aa8762b5.png"
                alt="NATTON SkillX Junior"
                className="h-20 sm:h-24 w-auto mx-auto object-contain"
              />
              <div>
                <h3 className="font-display font-bold text-[#0B1B4A] mb-1">Chapter PPT not ready yet</h3>
                <p className="text-sm text-slate-500 max-w-lg mx-auto">
                  Generate a branded chapter-wise presentation with detailed definitions, real-world examples, check questions, and answers revealed at the end of the slides — with the company logo on every slide.
                </p>
              </div>
              {isStaff && (
                <button
                  onClick={() => void handleGenerateChapterPpt()}
                  disabled={preparing}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-[#0B1B4A] text-white rounded-xl hover:bg-[#132866] cursor-pointer disabled:opacity-60"
                >
                  {preparing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  {preparing ? 'Building Chapter PPT...' : 'Generate Chapter PPT'}
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-500 font-mono tabular-nums">
                  <span>
                    Slide {slideIdx + 1} of {ppt.slides.length}
                  </span>
                  {lesson.chapterName && (
                    <span className="font-sans text-slate-400">· {lesson.chapterName}</span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {isStaff && (
                    <button
                      onClick={() => void handleGenerateChapterPpt()}
                      disabled={preparing}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-sky-50 border border-sky-200 text-[#0284C7] rounded-lg hover:bg-sky-100 cursor-pointer disabled:opacity-60"
                    >
                      {preparing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                      Regenerate Chapter PPT
                    </button>
                  )}
                  <button
                    onClick={() => setShowNotes((v) => !v)}
                    className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    {showNotes ? 'Hide Speaker Notes' : 'Show Speaker Notes'}
                  </button>
                  <button
                    onClick={() => void runDownload('pptx', () => downloadPptxDeck(lesson, ppt, classNameLabel, subjectNameLabel))}
                    disabled={Boolean(downloading)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-[#0B1B4A] text-white rounded-lg hover:bg-[#132866] cursor-pointer disabled:opacity-60"
                  >
                    {downloading === 'pptx' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                    Download Branded PPTX
                  </button>
                </div>
              </div>

              {currentSlide && (() => {
                const layoutKey = String(currentSlide.layoutType || '').toLowerCase();
                const isCover = currentSlide.slideNumber === 1 || layoutKey === 'cover';
                const isQuestion =
                  layoutKey === 'question' ||
                  /ask the class|check question|challenge question/i.test(currentSlide.title);
                const isAnswerKey =
                  layoutKey === 'answer_key' || /answer key/i.test(currentSlide.title);
                const isDefinition = layoutKey === 'definition' && !isAnswerKey && !isQuestion;
                const isExample = layoutKey === 'example' && !isAnswerKey && !isQuestion;
                const firstAnswerIdx = ppt.slides.findIndex(
                  (s) =>
                    String(s.layoutType || '').toLowerCase() === 'answer_key' ||
                    /answer key/i.test(s.title)
                );

                const cardClasses = isCover
                  ? 'bg-[#0B1B4A] border-[#0B1B4A] text-white'
                  : isQuestion
                    ? 'bg-amber-50/70 border-amber-300 text-[#0F172A]'
                    : isAnswerKey
                      ? 'bg-emerald-50/70 border-emerald-300 text-[#0F172A]'
                      : isDefinition
                        ? 'bg-sky-50/60 border-sky-200 text-[#0F172A]'
                        : isExample
                          ? 'bg-teal-50/50 border-teal-200 text-[#0F172A]'
                          : 'bg-white border-slate-200 text-[#0F172A]';

                const badgeLabel = isDefinition
                  ? 'Detailed Definition'
                  : isExample
                    ? 'Real-World Example'
                    : isQuestion
                      ? 'Ask the Class · Answers at End'
                      : isAnswerKey
                        ? 'Answer Key'
                        : layoutKey === 'story'
                          ? 'Story Behind It'
                          : layoutKey === 'recap'
                            ? 'Chapter Recap'
                            : layoutKey === 'activity'
                              ? 'Hands-on Activity'
                              : null;

                const badgeColor = isQuestion
                  ? 'bg-amber-100 text-amber-900 border-amber-300'
                  : isAnswerKey
                    ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                    : isDefinition
                      ? 'bg-sky-100 text-[#0369A1] border-sky-200'
                      : isExample
                        ? 'bg-teal-100 text-teal-900 border-teal-200'
                        : 'bg-slate-100 text-slate-700 border-slate-200';

                return (
                  <div
                    className={`border rounded-2xl p-6 sm:p-10 min-h-[400px] flex flex-col justify-between transition-colors ${cardClasses}`}
                  >
                    <div>
                      {/* Slide Header with Company Logo on EVERY SINGLE SLIDE */}
                      <div className="flex items-start justify-between gap-4 mb-5">
                        <div>
                          <div className="flex flex-wrap items-center gap-2 mb-2">
                            <span
                              className={`text-xs font-mono tabular-nums ${
                                isCover ? 'text-sky-300' : 'text-[#0284C7]'
                              }`}
                            >
                              Slide {currentSlide.slideNumber} of {ppt.slides.length} · {classNameLabel}
                            </span>
                            {!isCover && badgeLabel && (
                              <span
                                className={`inline-flex items-center px-2 py-0.5 text-[11px] font-semibold rounded border ${badgeColor}`}
                              >
                                {badgeLabel}
                              </span>
                            )}
                          </div>
                          <h2
                            className={`font-display text-2xl sm:text-3xl font-bold ${
                              isCover ? 'text-white' : 'text-[#0B1B4A]'
                            }`}
                          >
                            {currentSlide.title}
                          </h2>
                        </div>
                        <div
                          className={`shrink-0 rounded-xl px-3 py-1.5 border ${
                            isCover
                              ? 'bg-white border-white/80 shadow-sm'
                              : 'bg-white border-slate-200 shadow-xs'
                          }`}
                        >
                          <img
                            src="/assets/aistudio/skillx_junior_aa8762b5.png"
                            alt="NATTON SkillX Junior"
                            className="h-16 sm:h-20 w-auto object-contain"
                          />
                        </div>
                      </div>

                      <div className="grid md:grid-cols-12 gap-6 items-stretch">
                        <div
                          className={`${isCover ? 'md:col-span-7' : 'md:col-span-7'} rounded-xl p-5 flex flex-col justify-between ${
                            isCover
                              ? 'bg-white/5 border border-white/10'
                              : 'bg-white border border-slate-200/80 shadow-xs'
                          }`}
                        >
                          <ul
                            className={`space-y-3 text-base leading-relaxed ${
                              isQuestion || isAnswerKey ? 'list-none pl-0' : 'list-disc pl-5'
                            } ${isCover ? 'text-slate-100' : 'text-slate-800'}`}
                          >
                            {currentSlide.bullets.map((b, i) => (
                              <li
                                key={i}
                                className={
                                  isQuestion
                                    ? 'bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5 font-medium text-[#0B1B4A]'
                                    : isAnswerKey
                                      ? 'bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2.5 font-medium text-emerald-950'
                                      : ''
                                }
                              >
                                {b}
                              </li>
                            ))}
                          </ul>
                          {isQuestion && firstAnswerIdx !== -1 && (
                            <div className="mt-4 pt-3 border-t border-amber-200 flex items-center justify-between gap-2 text-xs text-amber-900">
                              <span>Think first before peeking at the answer!</span>
                              <button
                                onClick={() => setSlideIdx(firstAnswerIdx)}
                                className="font-semibold text-[#0B1B4A] underline hover:text-[#0284C7] cursor-pointer"
                              >
                                Jump to Answer Key (Slide {firstAnswerIdx + 1})
                              </button>
                            </div>
                          )}
                        </div>

                        {(() => {
                          const visual = resolveSlideVisual(currentSlide);
                          return (
                            <div
                              className={`md:col-span-5 rounded-xl border p-3 flex flex-col gap-2.5 ${
                                isCover
                                  ? 'bg-white/10 border-sky-300/40'
                                  : isQuestion
                                    ? 'bg-amber-100/60 border-amber-200'
                                    : isAnswerKey
                                      ? 'bg-emerald-100/60 border-emerald-200'
                                      : 'bg-[#F8FAFC] border-slate-200'
                              }`}
                            >
                              <div className="overflow-hidden rounded-lg bg-white border border-slate-200/70 aspect-[4/3]">
                                <img
                                  src={visual.src}
                                  alt={visual.alt}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              </div>
                              <div className="flex items-start justify-between gap-2 px-1">
                                <p
                                  className={`text-xs leading-relaxed ${
                                    isCover ? 'text-sky-100' : 'text-slate-600'
                                  }`}
                                >
                                  {currentSlide.visualCue || visual.label}
                                </p>
                                {isStaff && (
                                  <button
                                    type="button"
                                    onClick={() => setShowImagePicker((v) => !v)}
                                    className={`shrink-0 inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border cursor-pointer ${
                                      isCover
                                        ? 'bg-white/15 border-white/30 text-white hover:bg-white/25'
                                        : 'bg-white border-slate-200 text-[#0B1B4A] hover:bg-slate-100'
                                    }`}
                                    title="Change slide illustration or upload photo"
                                  >
                                    <ImagePlus className="w-3 h-3" />
                                    Image
                                  </button>
                                )}
                              </div>
                              {isStaff && showImagePicker && (
                                <div className="bg-white border border-slate-200 rounded-lg p-2.5 space-y-2 text-[#0B1B4A]">
                                  <div className="grid grid-cols-3 gap-1.5 max-h-56 overflow-y-auto pr-0.5">
                                    {SLIDE_VISUAL_LIST.map((item) => (
                                      <button
                                        key={item.key}
                                        type="button"
                                        onClick={() => void handleUpdateSlideVisual(slideIdx, { imageKey: item.key })}
                                        className={`group overflow-hidden rounded-md border text-left cursor-pointer ${
                                          visual.key === item.key && visual.label !== 'Custom Image'
                                            ? 'border-[#00A8E8] ring-1 ring-[#00A8E8]'
                                            : 'border-slate-200 hover:border-slate-300'
                                        }`}
                                      >
                                        <img
                                          src={item.src}
                                          alt={item.label}
                                          referrerPolicy="no-referrer"
                                          className="w-full h-11 object-cover"
                                        />
                                        <div className="text-[10px] leading-tight px-1 py-0.5 truncate bg-slate-50">
                                          {item.label}
                                        </div>
                                      </button>
                                    ))}
                                  </div>
                                  <label className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium bg-sky-50 border border-sky-200 text-[#0284C7] rounded-md hover:bg-sky-100 cursor-pointer">
                                    <Upload className="w-3 h-3" />
                                    Upload Custom Photo
                                    <input
                                      type="file"
                                      accept="image/*"
                                      className="hidden"
                                      onChange={(e) => {
                                        const f = e.target.files?.[0];
                                        if (f) handleUploadCustomSlideImage(slideIdx, f);
                                        e.target.value = '';
                                      }}
                                    />
                                  </label>
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    </div>

                    <div className="mt-7 space-y-2.5">
                      {currentSlide.takeaway && (
                        <div
                          className={`pt-3.5 border-t text-sm font-medium ${
                            isCover
                              ? 'border-white/15 text-[#FBB03B]'
                              : isQuestion
                                ? 'border-amber-200 text-amber-950'
                                : isAnswerKey
                                  ? 'border-emerald-200 text-emerald-950'
                                  : 'border-slate-200 text-[#0B1B4A]'
                          }`}
                        >
                          {isQuestion ? 'Reminder: ' : isAnswerKey ? 'Check: ' : 'Takeaway: '}
                          {currentSlide.takeaway}
                        </div>
                      )}
                      <div
                        className={`flex items-center justify-between text-[11px] ${
                          isCover ? 'text-sky-200/80' : 'text-slate-400'
                        }`}
                      >
                        <span>
                          NATTON SkillX Junior · {subjectNameLabel}
                          {lesson.chapterName ? ` · ${lesson.chapterName}` : ''}
                        </span>
                        <span className="font-mono tabular-nums">
                          {currentSlide.slideNumber} / {ppt.slides.length}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {showNotes && currentSlide?.speakerNotes && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-950">
                  <div className="text-xs font-semibold text-amber-900 mb-1">Speaker Notes</div>
                  <p>{currentSlide.speakerNotes}</p>
                </div>
              )}

              <div className="flex items-center justify-between gap-4">
                <button
                  onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
                  disabled={slideIdx === 0}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-[#0B1B4A] disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                  Previous
                </button>
                <div className="hidden md:flex items-center gap-1 overflow-x-auto max-w-xl">
                  {ppt.slides.map((s, idx) => {
                    const lt = String(s.layoutType || '').toLowerCase();
                    const isQ = lt === 'question' || /ask the class|check question|challenge question/i.test(s.title);
                    const isA = lt === 'answer_key' || /answer key/i.test(s.title);
                    return (
                      <button
                        key={s.slideNumber}
                        onClick={() => setSlideIdx(idx)}
                        title={s.title}
                        className={`w-7 h-7 text-xs font-mono rounded-md transition-colors cursor-pointer tabular-nums shrink-0 ${
                          idx === slideIdx
                            ? 'bg-[#0B1B4A] text-white'
                            : isQ
                              ? 'bg-amber-50 border border-amber-300 text-amber-900 hover:bg-amber-100'
                              : isA
                                ? 'bg-emerald-50 border border-emerald-300 text-emerald-900 hover:bg-emerald-100'
                                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {s.slideNumber}
                      </button>
                    );
                  })}
                </div>
                <button
                  onClick={() => setSlideIdx((i) => Math.min(ppt.slides.length - 1, i + 1))}
                  disabled={slideIdx === ppt.slides.length - 1}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B1B4A] text-white rounded-lg text-sm font-medium disabled:opacity-40 cursor-pointer"
                >
                  Next
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* SECTION 05: VIDEO SCRIPT */}
      {(tab === 'all' || tab === 'video') && (
        <div id="section-video" className="space-y-4 scroll-mt-24">
          {tab === 'all' && (
            <div className="flex items-center gap-3 pt-4 border-t border-slate-200/80">
              <div className="h-6 w-1.5 rounded-full bg-[#7CB518]" />
              <h2 className="font-display text-lg font-bold text-[#0B1B4A]">
                05 · Story-First Video Script
              </h2>
            </div>
          )}
          {loadingAssets ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-sm text-slate-500">
              Loading video script...
            </div>
          ) : !video?.scenes?.length ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-4">
              <Video className="w-8 h-8 text-slate-400 mx-auto" />
              <div>
                <h3 className="font-display font-bold text-[#0B1B4A] mb-1">Video script not prepared yet</h3>
                <p className="text-sm text-slate-500 max-w-md mx-auto">
                  Every video script starts with the relatable story behind the topic or AI tool before revealing the main concept.
                </p>
              </div>
              {isStaff && (
                <button
                  onClick={() => void handlePrepareVideoOnly()}
                  disabled={preparing}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0B1B4A] text-white text-sm font-semibold rounded-lg hover:bg-[#132866] cursor-pointer disabled:opacity-60"
                >
                  {preparing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  {preparing ? 'Writing Story-First Script...' : 'Generate Story-First Video Script'}
                </button>
              )}
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
                <div>
                  <h2 className="font-display text-xl font-bold text-[#0B1B4A]">
                    Story-First Video Script
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Estimated duration: {video.durationMinutes} min · Tone: {video.voiceoverTone || 'Warm storyteller'} · Opens with backstory before main topic
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => void handleCopyScript()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    {copiedScript ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedScript ? 'Copied' : 'Copy Script'}
                  </button>
                  <button
                    onClick={handleDownloadScriptTxt}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#0B1B4A] text-white rounded-lg hover:bg-[#132866] cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Script TXT
                  </button>
                  {isStaff && (
                    <button
                      onClick={() => void handlePrepareVideoOnly()}
                      disabled={preparing}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-sky-50 border border-sky-200 text-[#0284C7] rounded-lg hover:bg-sky-100 cursor-pointer disabled:opacity-50"
                    >
                      {preparing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                      Regenerate
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-4">
                {video.scenes.map((scene) => {
                  const isBackstory = scene.sceneNumber <= 3;
                  return (
                    <div
                      key={scene.sceneNumber}
                      className={`p-5 rounded-xl border grid md:grid-cols-12 gap-4 ${
                        isBackstory
                          ? 'bg-amber-50/50 border-amber-200'
                          : 'bg-white border-slate-200'
                      }`}
                    >
                      <div className="md:col-span-3">
                        <div className="flex items-center gap-2 font-mono text-xs text-slate-500 tabular-nums">
                          <span>Scene {scene.sceneNumber} · {scene.durationSec}s</span>
                        </div>
                        <div className="font-display font-bold text-[#0B1B4A] mt-0.5">{scene.stage}</div>
                        {isBackstory && (
                          <div className="text-xs font-medium text-amber-800 mt-1">
                            Story Before Main Topic
                          </div>
                        )}
                        {scene.onScreenText && (
                          <div className="text-xs text-[#0284C7] mt-1.5">
                            On-screen: “{scene.onScreenText}”
                          </div>
                        )}
                      </div>
                      <div className="md:col-span-4 text-sm text-slate-600">
                        <div className="text-xs font-semibold text-slate-500 mb-1">Visual Direction</div>
                        <p className="leading-relaxed">{scene.visualDescription}</p>
                      </div>
                      <div className="md:col-span-5 text-sm text-slate-800">
                        <div className="text-xs font-semibold text-slate-500 mb-1">Spoken Narration</div>
                        <p className="leading-relaxed">{scene.narration}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SECTION 06: DAILY ASSIGNMENT & WEEKLY WORKSHEET */}
      {(tab === 'all' || tab === 'assignment') && (
        <div id="section-assignment" className="space-y-6 scroll-mt-24">
          {tab === 'all' && (
            <div className="flex items-center gap-3 pt-4 border-t border-slate-200/80">
              <div className="h-6 w-1.5 rounded-full bg-[#F15A29]" />
              <h2 className="font-display text-lg font-bold text-[#0B1B4A]">
                06 · Daily Assignment &amp; Sunday Weekly Worksheet
              </h2>
            </div>
          )}
          {/* Saturday Homework Checklist inside Assignment tab */}
          {isSaturdayLesson(lesson) && (
            <div className="bg-orange-50/60 border border-orange-200 rounded-2xl overflow-hidden">
              <div className="h-1 w-full bg-[#F15A29]" />
              <div className="p-5 sm:p-6 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#F15A29]">
                  <CalendarCheck2 className="w-4 h-4" />
                  Saturday Homework Checklist
                </div>
                <h3 className="font-display text-lg font-bold text-[#0B1B4A]">
                  What to Practice After Today’s Saturday Class
                </h3>
                <ul className="space-y-2 text-sm text-slate-700">
                  {buildSaturdayHomework(lesson).map((item, idx) => (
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
            </div>
          )}

          {/* Sunday Whole-Week Assignment (Questions Only, Single Document) */}
          <div className="bg-sky-50/70 border border-sky-200 rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-xs font-semibold text-[#0284C7] mb-0.5">
                  Sunday Whole-Week Worksheet · Questions Only (No Answers)
                </div>
                <h3 className="font-display text-lg font-bold text-[#0B1B4A]">
                  Week {Math.max(1, Math.ceil((lesson.dayNumber || 1) / 2))} Combined Assignment Document
                </h3>
                <p className="text-xs text-slate-600 mt-1 max-w-2xl">
                  Combines the week’s topics, examples, practical lab & quiz into one printable sheet with MCQs, Fill in the Blanks (Word Bank), True/False, Match the Following, Short Answers, and Application Questions.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {isStaff && (
                  <button
                    onClick={() => void handleGenerateWeeklyWorksheet(false)}
                    disabled={preparing}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#0284C7] text-white rounded-lg hover:bg-sky-700 cursor-pointer disabled:opacity-60"
                  >
                    {preparing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    {weeklyWorksheet ? 'Regenerate Weekly Sheet' : 'Generate Sunday Weekly Sheet'}
                  </button>
                )}
                {weeklyWorksheet && (
                  <button
                    onClick={() =>
                      void runDownload('weekly-pdf', () =>
                        downloadWeeklyWorksheetPdf(weeklyWorksheet, classNameLabel, subjectNameLabel)
                      )
                    }
                    disabled={Boolean(downloading)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#0B1B4A] text-white rounded-lg hover:bg-[#132866] cursor-pointer disabled:opacity-60"
                  >
                    {downloading === 'weekly-pdf' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                    Download Worksheet PDF
                  </button>
                )}
              </div>
            </div>

            {weeklyWorksheet && (
              <div className="bg-white border border-sky-200 rounded-xl p-5 sm:p-6 space-y-5 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                  <div>
                    <div className="font-display font-bold text-[#0B1B4A] text-base">
                      {weeklyWorksheet.title}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {weeklyWorksheet.weekLabel} · Total Marks: {weeklyWorksheet.totalMarks} · Questions Only
                    </div>
                  </div>
                  <img
                    src="/assets/aistudio/skillx_junior_aa8762b5.png"
                    alt="NATTON SkillX Junior"
                    className="h-16 sm:h-20 w-auto object-contain"
                  />
                </div>

                {weeklyWorksheet.mcqs?.length > 0 && (
                  <div className="space-y-2.5">
                    <h4 className="font-display font-bold text-[#0B1B4A] text-sm">Section A — Multiple Choice Questions</h4>
                    {weeklyWorksheet.mcqs.map((q, idx) => (
                      <div key={q.id} className="p-3 bg-[#F8FAFC] border border-slate-200 rounded-lg space-y-1.5">
                        <p className="font-medium text-slate-800">{idx + 1}. {q.question}</p>
                        <div className="grid sm:grid-cols-2 gap-1 text-xs text-slate-600 pl-3">
                          {q.options.slice(0, 4).map((opt, oi) => (
                            <span key={oi}>( {['A', 'B', 'C', 'D'][oi]} ) {opt}</span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {weeklyWorksheet.fillInTheBlanks?.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="font-display font-bold text-[#0B1B4A] text-sm">Section B — Fill in the Blanks</h4>
                    {weeklyWorksheet.wordBank && weeklyWorksheet.wordBank.length > 0 && (
                      <div className="px-3 py-2 bg-sky-50 border border-sky-200 rounded-lg text-xs text-[#0369A1]">
                        <strong>Word Bank:</strong> {weeklyWorksheet.wordBank.join('  ·  ')}
                      </div>
                    )}
                    <ol className="list-decimal pl-5 space-y-1.5 text-slate-700">
                      {weeklyWorksheet.fillInTheBlanks.map((item) => (
                        <li key={item.id}>{item.prompt}</li>
                      ))}
                    </ol>
                  </div>
                )}

                {weeklyWorksheet.trueFalse?.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="font-display font-bold text-[#0B1B4A] text-sm">Section C — True or False</h4>
                    <ol className="list-decimal pl-5 space-y-1.5 text-slate-700">
                      {weeklyWorksheet.trueFalse.map((item) => (
                        <li key={item.id}>
                          {item.statement} <span className="text-slate-400 font-mono text-xs">[ ________ ]</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}

                {weeklyWorksheet.matchFollowing?.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="font-display font-bold text-[#0B1B4A] text-sm">Section D — Match the Following</h4>
                    <div className="grid grid-cols-2 gap-3 text-xs bg-[#F8FAFC] border border-slate-200 rounded-lg p-3">
                      <div className="space-y-1.5">
                        <div className="font-semibold text-[#0B1B4A]">Column A</div>
                        {weeklyWorksheet.matchFollowing.map((p, i) => (
                          <div key={p.id}>{i + 1}. {p.columnA}</div>
                        ))}
                      </div>
                      <div className="space-y-1.5">
                        <div className="font-semibold text-[#0B1B4A]">Column B</div>
                        {weeklyWorksheet.matchFollowing.map((p, i) => (
                          <div key={p.id}>{['a', 'b', 'c', 'd', 'e', 'f'][i] || i + 1}) {p.columnB}</div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {weeklyWorksheet.shortQuestions?.length > 0 && (
                  <div className="space-y-1.5">
                    <h4 className="font-display font-bold text-[#0B1B4A] text-sm">Section E — Short Answer Questions</h4>
                    <ol className="list-decimal pl-5 space-y-1.5 text-slate-700">
                      {weeklyWorksheet.shortQuestions.map((q) => (
                        <li key={q.id}>{q.prompt}</li>
                      ))}
                    </ol>
                  </div>
                )}

                {weeklyWorksheet.applicationQuestions?.length > 0 && (
                  <div className="space-y-1.5">
                    <h4 className="font-display font-bold text-[#0B1B4A] text-sm">Section F — Application & Real-Life Example Questions</h4>
                    <ol className="list-decimal pl-5 space-y-1.5 text-slate-700">
                      {weeklyWorksheet.applicationQuestions.map((q) => (
                        <li key={q.id}>{q.prompt}</li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>
            )}
          </div>

          {loadingAssets ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-sm text-slate-500">
              Loading daily assignment...
            </div>
          ) : !assignment ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-4">
              <ClipboardCheck className="w-8 h-8 text-slate-400 mx-auto" />
              <div>
                <h3 className="font-display font-bold text-[#0B1B4A] mb-1">Assignment coming soon</h3>
                <p className="text-sm text-slate-500">Once generated and published, today’s practice tasks will appear here.</p>
              </div>
              {isStaff && (
                <button
                  onClick={() => void handlePrepareBundle()}
                  disabled={preparing}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0B1B4A] text-white text-sm font-semibold rounded-lg hover:bg-[#132866] cursor-pointer disabled:opacity-60"
                >
                  {preparing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  {preparing ? 'Preparing...' : 'Prepare Assignment Now'}
                </button>
              )}
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-8">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
                <div>
                  <div className="text-xs text-slate-500 mb-1">
                    Difficulty: {assignment.difficulty} · Day {lesson.dayNumber} Practice
                  </div>
                  <h2 className="font-display text-2xl font-bold text-[#0B1B4A]">Daily Assignment</h2>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => void runDownload('assign-pdf', () => downloadAssignmentPdf(lesson, assignment, classNameLabel, subjectNameLabel, null, false))}
                    disabled={Boolean(downloading)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 text-[#0B1B4A] rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-60"
                  >
                    {downloading === 'assign-pdf' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                    Assignment Questions PDF
                  </button>
                  {isStaff && answerKey && (
                    <>
                      <button
                        onClick={() => setShowAnswerKey((v) => !v)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-amber-50 border border-amber-300 text-amber-900 rounded-lg hover:bg-amber-100 cursor-pointer"
                      >
                        {showAnswerKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        {showAnswerKey ? 'Hide Answer Key' : 'View Answer Key'}
                      </button>
                      <button
                        onClick={() => void runDownload('key-pdf', () => downloadAssignmentPdf(lesson, assignment, classNameLabel, subjectNameLabel, answerKey, true))}
                        disabled={Boolean(downloading)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#0B1B4A] text-white rounded-lg hover:bg-[#132866] cursor-pointer disabled:opacity-60"
                      >
                        {downloading === 'key-pdf' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                        Assignment + Answers PDF
                      </button>
                    </>
                  )}
                </div>
              </div>

              {(
                [
                  ['A. Remember', assignment.remember],
                  ['B. Understand', assignment.understand],
                  ['C. Apply', assignment.apply],
                  ['D. Think', assignment.think],
                ] as const
              ).map(([sectionLabel, list]) => (
                <section key={sectionLabel} className="space-y-4">
                  <h3 className="font-display text-base font-bold text-[#0B1B4A]">{sectionLabel}</h3>
                  {list.map((q) => (
                    <div key={q.id} className="space-y-2">
                      <label className="block text-sm font-medium text-slate-800">
                        <span className="font-mono text-xs text-[#0284C7] mr-2">{q.id}.</span>
                        {q.prompt}
                      </label>
                      {q.hint && <p className="text-xs text-slate-500">Hint: {q.hint}</p>}
                      <textarea
                        rows={2}
                        value={responses[q.id] || ''}
                        onChange={(e) => setResponses((prev) => ({ ...prev, [q.id]: e.target.value }))}
                        placeholder="Write your answer here..."
                        className="w-full px-3.5 py-2.5 text-sm bg-[#F8FAFC] border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0284C7]/30 focus:border-[#0284C7]"
                      />
                    </div>
                  ))}
                </section>
              ))}

              {/* Creative Activity */}
              <section className="bg-[#F0F9FF] border border-[#BAE6FD] rounded-xl p-5 space-y-2">
                <div className="text-xs font-semibold text-[#0284C7]">E. Creative Activity</div>
                <h3 className="font-display text-lg font-bold text-[#0B1B4A]">
                  {assignment.creativeActivity.title}
                </h3>
                <p className="text-sm text-slate-700 leading-relaxed">
                  {assignment.creativeActivity.instructions}
                </p>
                <p className="text-xs text-slate-600">
                  <strong>Deliverable:</strong> {assignment.creativeActivity.deliverable}
                </p>
                <textarea
                  rows={2}
                  value={responses['C1'] || ''}
                  onChange={(e) => setResponses((prev) => ({ ...prev, C1: e.target.value }))}
                  placeholder="Share what you discovered or built..."
                  className="w-full mt-2 px-3.5 py-2.5 text-sm bg-white border border-sky-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0284C7]/30"
                />
              </section>

              {/* Staff-Only Answer Key */}
              {isStaff && showAnswerKey && answerKey && (
                <section className="bg-amber-50 border border-amber-200 rounded-xl p-5 space-y-4">
                  <div className="text-xs font-semibold text-amber-900">
                    Teacher & Admin Answer Key (Hidden from Students)
                  </div>
                  <div className="divide-y divide-amber-200/70">
                    {answerKey.answers.map((a) => (
                      <div key={a.questionId} className="py-3 text-sm">
                        <div className="font-semibold text-[#0B1B4A]">
                          [{a.questionId}] {a.section}
                        </div>
                        <p className="text-slate-800 mt-0.5">{a.answer}</p>
                        {a.explanation && <p className="text-xs text-slate-600 mt-0.5">{a.explanation}</p>}
                      </div>
                    ))}
                  </div>
                </section>
              )}

              <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4">
                <p className="text-xs text-slate-500">
                  Your written answers save directly to your cloud account so you can edit from any device.
                </p>
                <button
                  onClick={() => void markProgress({ assignmentSubmitted: true, assignmentResponses: responses }, 'Assignment saved and submitted!')}
                  disabled={saving}
                  className="px-5 py-2.5 bg-[#0B1B4A] text-white text-sm font-medium rounded-lg hover:bg-[#132866] transition-colors cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Saving...' : progress?.assignmentSubmitted ? 'Update Submission' : 'Submit Assignment'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SECTION 07: STAFF-ONLY ADMIN STORED RECORD, ANSWER KEY, QUALITY CHECK & VERSION HISTORY */}
      {isStaff && (tab === 'all') && (
        <div id="section-admin-details" className="space-y-5 scroll-mt-24 pt-4 border-t border-slate-200/80">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="h-6 w-1.5 rounded-full bg-[#0B1B4A]" />
              <h2 className="font-display text-lg font-bold text-[#0B1B4A]">
                07 · Admin Stored Details, Answer Key &amp; History
              </h2>
            </div>
            {onOpenEditor && (
              <button
                onClick={onOpenEditor}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#0B1B4A] text-white rounded-lg hover:bg-[#132866] cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Edit / AI Studio
              </button>
            )}
          </div>

          {/* Stored Lesson Metadata */}
          <div className="bg-white border border-slate-200/80 rounded-2xl p-6 grid sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
            <div>
              <div className="text-xs text-slate-500">Status</div>
              <div className="font-semibold text-[#0B1B4A] capitalize mt-0.5">{lesson.status}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Version</div>
              <div className="font-mono font-semibold text-[#0B1B4A] tabular-nums mt-0.5">v{lesson.versionNumber || 1}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Last Updated By</div>
              <div className="font-medium text-[#0B1B4A] mt-0.5 truncate">{lesson.updatedByName || 'Staff'}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Schedule</div>
              <div className="font-mono text-xs text-[#0B1B4A] tabular-nums mt-0.5">
                Day {lesson.dayNumber}{lesson.scheduledDate ? ` · ${lesson.scheduledDate}` : ''}
              </div>
            </div>
          </div>

          {/* Stored Answer Key (Always Staff-Only) */}
          {answerKey && answerKey.answers?.length > 0 && (
            <div className="bg-amber-50/80 border border-amber-200 rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-amber-900">
                    Hidden from Students · Teacher &amp; Admin Only
                  </div>
                  <h3 className="font-display font-bold text-[#0B1B4A] text-base">
                    Stored Assignment Answer Key ({answerKey.answers.length} items)
                  </h3>
                </div>
                {assignment && (
                  <button
                    onClick={() => void runDownload('key-pdf-bottom', () => downloadAssignmentPdf(lesson, assignment, classNameLabel, subjectNameLabel, answerKey, true))}
                    disabled={Boolean(downloading)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#0B1B4A] text-white rounded-lg hover:bg-[#132866] cursor-pointer disabled:opacity-60"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Assignment + Answers PDF
                  </button>
                )}
              </div>
              {answerKey.gradingNotes && (
                <p className="text-xs text-amber-950 bg-white/70 border border-amber-200/70 rounded-lg px-3 py-2">
                  <strong>Grading Notes:</strong> {answerKey.gradingNotes}
                </p>
              )}
              <div className="divide-y divide-amber-200/70">
                {answerKey.answers.map((a) => (
                  <div key={a.questionId} className="py-2.5 text-sm">
                    <div className="font-semibold text-[#0B1B4A]">
                      [{a.questionId}] {a.section}
                    </div>
                    <p className="text-slate-800 mt-0.5">{a.answer}</p>
                    {a.explanation && <p className="text-xs text-slate-600 mt-0.5">{a.explanation}</p>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Pre-Publish Quality Report */}
          {lesson.qualityReport && (
            <div className="bg-white border border-slate-200/80 rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-display font-bold text-[#0B1B4A]">
                  <ShieldCheck className="w-5 h-5 text-[#7CB518]" />
                  Saved Pre-Publish Quality Report
                </div>
                <span className={`text-xs font-semibold ${lesson.qualityReport.overallReady ? 'text-emerald-700' : 'text-amber-700'}`}>
                  {lesson.qualityReport.overallReady ? 'Ready to publish ✓' : 'Needs review'}
                </span>
              </div>
              <p className="text-sm text-slate-600">{lesson.qualityReport.summary}</p>
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {lesson.qualityReport.checks.map((c) => (
                  <div key={c.label} className="p-3.5 bg-[#F8FAFC] border border-slate-200 rounded-xl text-xs">
                    <div className="flex items-center gap-1.5 font-semibold text-[#0B1B4A] mb-1">
                      <CheckCircle2 className={`w-3.5 h-3.5 ${c.passed ? 'text-emerald-600' : 'text-amber-600'}`} />
                      {c.label}
                    </div>
                    <p className="text-slate-600 leading-relaxed">{c.note}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Version History */}
          <div className="bg-white border border-slate-200/80 rounded-2xl p-6 space-y-3">
            <div className="flex items-center gap-2 font-display font-bold text-[#0B1B4A]">
              <History className="w-4 h-4 text-[#0284C7]" />
              Saved Version History ({versions.length})
            </div>
            {versions.length === 0 ? (
              <p className="text-xs text-slate-500">No historical version snapshots saved yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {versions.map((v) => (
                  <div key={v.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-mono font-semibold text-[#0B1B4A] tabular-nums mr-2">v{v.versionNumber}</span>
                      <span className="font-medium text-slate-800">{v.label}</span>
                      {v.authorName && <span className="text-slate-500"> · {v.authorName}</span>}
                    </div>
                    <span className="text-slate-500 truncate max-w-xs">{v.title}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Lesson Completion Summary Card */}
      {(isComplete || progress?.theoryCompleted) && (
        <div className="bg-white border border-emerald-200 rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-lg font-bold text-[#0B1B4A]">
              {isComplete ? 'Great Job!' : 'Keep Going!'}
            </h3>
            <p className="text-sm text-slate-600">
              Day {lesson.dayNumber} — {lesson.title}
            </p>
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 mt-2">
              <span>Theory {progress?.theoryCompleted ? '✓' : 'pending'}</span>
              <span aria-hidden="true">·</span>
              <span>PPT {progress?.pptViewed ? '✓' : 'pending'}</span>
              <span aria-hidden="true">·</span>
              <span>Assignment {progress?.assignmentSubmitted ? '✓' : 'pending'}</span>
            </div>
          </div>
          <div className="text-right">
            <div className="font-display text-2xl font-bold text-[#0B1B4A] tabular-nums">
              {completedDaysCount} / {Math.max(totalDaysInSubject, 1)}
            </div>
            <div className="text-xs text-slate-500">Days Completed</div>
          </div>
        </div>
      )}
    </div>
  );
}
