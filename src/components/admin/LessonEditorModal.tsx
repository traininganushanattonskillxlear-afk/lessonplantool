import {
  CheckCircle2,
  ClipboardCheck,
  FileArchive,
  History,
  Loader2,
  Presentation,
  RefreshCw,
  Save,
  Send,
  ShieldCheck,
  Sparkles,
  Video,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  apiGenerateAssignment,
  apiGenerateLesson,
  apiGeneratePpt,
  apiGenerateVideo,
  apiRunQualityCheck,
  apiTransformLesson,
  downloadLessonZip,
} from '../../lib/apiClient.ts';
import {
  fetchAnswerKey,
  fetchAssignment,
  fetchLessonVersions,
  fetchPptContent,
  fetchVideoContent,
  logAuditEvent,
  publishLessonBundle,
  saveAnswerKey,
  saveAssignment,
  saveLesson,
  savePptContent,
  saveVideoContent,
} from '../../lib/curriculumService.ts';
import type {
  AnswerKey,
  Assignment,
  Lesson,
  LessonVersion,
  PptContent,
  QualityReport,
  UserProfile,
  VideoContent,
} from '../../types/curriculum.ts';

interface LessonEditorModalProps {
  lesson: Lesson;
  classNameLabel: string;
  subjectNameLabel: string;
  syllabusContext: string;
  actor: UserProfile;
  onClose: () => void;
  onSaved: () => void;
}

export function LessonEditorModal({
  lesson,
  classNameLabel,
  subjectNameLabel,
  syllabusContext,
  actor,
  onClose,
  onSaved,
}: LessonEditorModalProps) {
  const [draft, setDraft] = useState<Lesson>(lesson);
  const [ppt, setPpt] = useState<PptContent | null>(null);
  const [video, setVideo] = useState<VideoContent | null>(null);
  const [assignment, setAssignment] = useState<Assignment | null>(null);
  const [answerKey, setAnswerKey] = useState<AnswerKey | null>(null);
  const [versions, setVersions] = useState<LessonVersion[]>([]);
  const [showVersions, setShowVersions] = useState(false);
  const [quality, setQuality] = useState<QualityReport | null>(lesson.qualityReport || null);
  const [selectedSection, setSelectedSection] = useState('story');
  const [sectionInstruction, setSectionInstruction] = useState('');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    void Promise.all([
      fetchPptContent(lesson.id).catch(() => null),
      fetchVideoContent(lesson.id).catch(() => null),
      fetchAssignment(lesson.id).catch(() => null),
      fetchAnswerKey(lesson.id).catch(() => null),
      fetchLessonVersions(lesson.id).catch(() => []),
    ]).then(([p, v, a, k, vers]) => {
      setPpt(p);
      setVideo(v);
      setAssignment(a);
      setAnswerKey(k);
      setVersions(vers);
    });
  }, [lesson.id]);

  const runAction = async (key: string, fn: () => Promise<void>) => {
    setBusyAction(key);
    setErrorMsg(null);
    setNotice(null);
    try {
      await fn();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Operation failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveManual = async (nextStatus?: Lesson['status'], label = 'Teacher Edited') => {
    const nextVersion = (draft.versionNumber || 1) + 1;
    const statusToUse = nextStatus || (draft.status === 'draft' ? 'ready' : draft.status);
    await saveLesson(
      {
        classId: draft.classId,
        subjectId: draft.subjectId,
        chapterId: draft.chapterId,
        chapterName: draft.chapterName,
        chapterNumber: draft.chapterNumber,
        topicId: draft.topicId,
        topicName: draft.topicName,
        subtopic: draft.subtopic,
        dayNumber: draft.dayNumber,
        scheduledDate: draft.scheduledDate || '',
        title: draft.title,
        learningObjective: draft.learningObjective || '',
        hook: draft.hook || '',
        story: draft.story || '',
        thinkingQuestion: draft.thinkingQuestion || '',
        conceptIntro: draft.conceptIntro || '',
        definition: draft.definition || '',
        simplerExplanation: draft.simplerExplanation || '',
        detailedExplanation: draft.detailedExplanation || '',
        keyFeatures: draft.keyFeatures || [],
        examples: draft.examples || [],
        analogy: draft.analogy || '',
        applications: draft.applications || [],
        misconceptions: draft.misconceptions || [],
        keyTerms: draft.keyTerms || [],
        takeaways: draft.takeaways || [],
        recap: draft.recap || [],
        thinkAboutIt: draft.thinkAboutIt || [],
        ...(draft.practicalActivity ? { practicalActivity: draft.practicalActivity } : {}),
        ...(draft.quizQuestions ? { quizQuestions: draft.quizQuestions } : {}),
        status: statusToUse,
        pptStatus: ppt ? 'ready' : draft.pptStatus || 'pending',
        videoStatus: video ? 'ready' : draft.videoStatus || 'pending',
        assignmentStatus: assignment ? 'ready' : draft.assignmentStatus || 'pending',
        versionNumber: nextVersion,
        updatedBy: actor.uid,
        updatedByName: actor.name,
        ...(quality ? { qualityReport: quality } : {}),
      },
      draft.id,
      { label, authorId: actor.uid, authorName: actor.name }
    );
    setDraft((prev) => ({ ...prev, versionNumber: nextVersion, status: statusToUse }));
    await logAuditEvent({
      actorId: actor.uid,
      actorName: actor.name,
      action: 'lesson_saved',
      targetType: 'lesson',
      targetId: draft.id,
      summary: `${label} — Day ${draft.dayNumber}: ${draft.title} (v${nextVersion})`,
    });
    const vers = await fetchLessonVersions(draft.id).catch(() => []);
    setVersions(vers);
    onSaved();
    setNotice(`Saved Version ${nextVersion} (${label}).`);
  };

  const handleGenerateTheory = () =>
    runAction('theory', async () => {
      const { lesson: generated } = await apiGenerateLesson({
        className: classNameLabel,
        subjectName: subjectNameLabel,
        syllabusContext,
        chapterName: draft.chapterName || 'Chapter',
        dayNumber: draft.dayNumber,
        topicName: draft.topicName || draft.title,
        subtopic: draft.subtopic || draft.title,
        learningObjective: draft.learningObjective,
      });
      const nextDraft = {
        ...draft,
        ...generated,
        status: 'ready' as const,
      };
      setDraft(nextDraft);
      const nextVersion = (draft.versionNumber || 0) + 1;
      await saveLesson(
        {
          ...nextDraft,
          classId: draft.classId,
          subjectId: draft.subjectId,
          chapterId: draft.chapterId,
          dayNumber: draft.dayNumber,
          title: nextDraft.title,
          status: 'ready',
          versionNumber: nextVersion,
          updatedBy: actor.uid,
          updatedByName: actor.name,
        },
        draft.id,
        { label: 'AI Generated Theory', authorId: actor.uid, authorName: actor.name }
      );
      setDraft((prev) => ({ ...prev, versionNumber: nextVersion }));
      onSaved();
      setNotice('Story-first theory lesson generated and saved!');
    });

  const handleTransform = (
    action: 'simplify' | 'detail' | 'change_examples' | 'more_examples' | 'regenerate_section'
  ) =>
    runAction(action, async () => {
      const { updates } = await apiTransformLesson({
        action,
        className: classNameLabel,
        lesson: draft as unknown as Record<string, unknown>,
        selectedSection: action === 'regenerate_section' ? selectedSection : undefined,
        instruction: action === 'regenerate_section' ? sectionInstruction : undefined,
      });
      setDraft((prev) => ({ ...prev, ...updates }));
      setNotice(`Applied "${action.replace('_', ' ')}" refinement. Review below and click Save.`);
    });

  const handleGeneratePpt = () =>
    runAction('ppt', async () => {
      const { slides } = await apiGeneratePpt({
        className: classNameLabel,
        subjectName: subjectNameLabel,
        chapterName: draft.chapterName || draft.title,
        mode: 'chapter',
        lesson: draft as unknown as Record<string, unknown>,
      });
      const nextPpt: Omit<PptContent, 'updatedAt'> = {
        lessonId: draft.id,
        classId: draft.classId,
        status: draft.status === 'published' ? 'published' : 'ready',
        slides,
      };
      await savePptContent(nextPpt);
      await saveLesson(
        {
          classId: draft.classId,
          subjectId: draft.subjectId,
          chapterId: draft.chapterId,
          dayNumber: draft.dayNumber,
          title: draft.title,
          status: draft.status,
          pptStatus: 'ready',
          versionNumber: draft.versionNumber,
          updatedBy: actor.uid,
          updatedByName: actor.name,
        },
        draft.id
      );
      setPpt(nextPpt);
      setDraft((prev) => ({ ...prev, pptStatus: 'ready' }));
      onSaved();
      setNotice(`Generated ${slides.length}-slide classroom PPT deck!`);
    });

  const handleGenerateVideo = () =>
    runAction('video', async () => {
      const { video: v } = await apiGenerateVideo({
        className: classNameLabel,
        subjectName: subjectNameLabel,
        lesson: draft as unknown as Record<string, unknown>,
      });
      const nextVid: Omit<VideoContent, 'updatedAt'> = {
        lessonId: draft.id,
        classId: draft.classId,
        durationMinutes: v.durationMinutes,
        voiceoverTone: v.voiceoverTone,
        status: draft.status === 'published' ? 'published' : 'ready',
        scenes: v.scenes,
      };
      await saveVideoContent(nextVid);
      await saveLesson(
        {
          classId: draft.classId,
          subjectId: draft.subjectId,
          chapterId: draft.chapterId,
          dayNumber: draft.dayNumber,
          title: draft.title,
          status: draft.status,
          videoStatus: 'ready',
          versionNumber: draft.versionNumber,
          updatedBy: actor.uid,
          updatedByName: actor.name,
        },
        draft.id
      );
      setVideo(nextVid);
      setDraft((prev) => ({ ...prev, videoStatus: 'ready' }));
      onSaved();
      setNotice(`Generated ${v.scenes.length}-scene video script blueprint!`);
    });

  const handleGenerateAssignment = () =>
    runAction('assignment', async () => {
      const { result } = await apiGenerateAssignment({
        className: classNameLabel,
        subjectName: subjectNameLabel,
        lesson: draft as unknown as Record<string, unknown>,
      });
      const nextAssign: Omit<Assignment, 'updatedAt'> = {
        lessonId: draft.id,
        classId: draft.classId,
        status: draft.status === 'published' ? 'published' : 'ready',
        difficulty: result.difficulty,
        remember: result.remember,
        understand: result.understand,
        apply: result.apply,
        think: result.think,
        creativeActivity: result.creativeActivity,
      };
      const nextKey: Omit<AnswerKey, 'updatedAt'> = {
        lessonId: draft.id,
        answers: result.answers,
        gradingNotes: result.gradingNotes,
      };
      await Promise.all([saveAssignment(nextAssign), saveAnswerKey(nextKey)]);
      await saveLesson(
        {
          classId: draft.classId,
          subjectId: draft.subjectId,
          chapterId: draft.chapterId,
          dayNumber: draft.dayNumber,
          title: draft.title,
          status: draft.status,
          assignmentStatus: 'ready',
          versionNumber: draft.versionNumber,
          updatedBy: actor.uid,
          updatedByName: actor.name,
        },
        draft.id
      );
      setAssignment(nextAssign);
      setAnswerKey(nextKey);
      setDraft((prev) => ({ ...prev, assignmentStatus: 'ready' }));
      onSaved();
      setNotice('Generated daily assignment and hidden teacher Answer Key!');
    });

  const handleQualityCheck = () =>
    runAction('quality', async () => {
      const { report } = await apiRunQualityCheck({
        className: classNameLabel,
        lesson: draft as unknown as Record<string, unknown>,
        ppt,
        assignment,
      });
      const savedReport: QualityReport = { ...report, checkedAt: new Date().toISOString() };
      setQuality(savedReport);
      await saveLesson(
        {
          classId: draft.classId,
          subjectId: draft.subjectId,
          chapterId: draft.chapterId,
          dayNumber: draft.dayNumber,
          title: draft.title,
          status: draft.status,
          versionNumber: draft.versionNumber || 1,
          qualityReport: savedReport,
          updatedBy: actor.uid,
          updatedByName: actor.name,
        },
        draft.id
      );
      onSaved();
      setNotice('8-point curriculum quality check complete and saved to cloud.');
    });

  const handlePublish = () =>
    runAction('publish', async () => {
      // Flush any unsaved editor changes and generated asset flags before publishing
      await handleSaveManual('published', 'Published Updates');
      await publishLessonBundle(
        {
          ...draft,
          pptStatus: ppt ? 'ready' : draft.pptStatus,
          videoStatus: video ? 'ready' : draft.videoStatus,
          assignmentStatus: assignment ? 'ready' : draft.assignmentStatus,
          status: 'published',
        },
        { uid: actor.uid, name: actor.name }
      );
      setDraft((prev) => ({
        ...prev,
        status: 'published',
        pptStatus: ppt ? 'ready' : prev.pptStatus,
        videoStatus: video ? 'ready' : prev.videoStatus,
        assignmentStatus: assignment ? 'ready' : prev.assignmentStatus,
      }));
      onSaved();
      setNotice('Lesson bundle and all generated assets published to all devices!');
    });

  const textField = (
    key: keyof Lesson,
    label: string,
    rows = 3
  ) => (
    <div>
      <label className="block text-xs font-semibold text-[#0B1B4A] mb-1">{label}</label>
      <textarea
        rows={rows}
        value={String(draft[key] || '')}
        onChange={(e) => setDraft((prev) => ({ ...prev, [key]: e.target.value }))}
        className="w-full px-3.5 py-2 text-sm bg-[#F8FAFC] border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0284C7]/30 focus:border-[#0284C7]"
      />
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-xs text-slate-500 font-mono tabular-nums">
              Day {draft.dayNumber} · {classNameLabel} · {subjectNameLabel} · v{draft.versionNumber} · {draft.status}
            </div>
            <h2 className="font-display text-xl font-bold text-[#0B1B4A] truncate">{draft.title}</h2>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setShowVersions((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <History className="w-3.5 h-3.5" />
              History ({versions.length})
            </button>
            <button
              onClick={() => void runAction('zip', () => downloadLessonZip({
                lesson: draft,
                className: classNameLabel,
                subjectName: subjectNameLabel,
                ppt,
                assignment,
                answerKey,
                video,
                includeQuizAnswers: true,
              }))}
              disabled={Boolean(busyAction)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg text-[#0B1B4A] hover:bg-slate-50 cursor-pointer"
            >
              <FileArchive className="w-3.5 h-3.5" />
              ZIP
            </button>
            <button
              onClick={onClose}
              className="p-2 text-slate-500 hover:text-[#0B1B4A] rounded-lg hover:bg-slate-100 cursor-pointer"
              aria-label="Close editor"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* AI Control Toolbar */}
        <div className="px-6 py-3 bg-[#F8FAFC] border-b border-slate-200 flex flex-wrap items-center gap-2">
          <button
            onClick={() => void handleGenerateTheory()}
            disabled={Boolean(busyAction)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#0B1B4A] text-white rounded-lg hover:bg-[#132866] cursor-pointer disabled:opacity-50"
          >
            {busyAction === 'theory' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            {draft.hook ? 'Regenerate Theory' : 'Generate Lesson'}
          </button>
          <button
            onClick={() => void handleTransform('simplify')}
            disabled={Boolean(busyAction)}
            className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-50"
          >
            Simplify
          </button>
          <button
            onClick={() => void handleTransform('detail')}
            disabled={Boolean(busyAction)}
            className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-50"
          >
            Make Detailed
          </button>
          <button
            onClick={() => void handleTransform('change_examples')}
            disabled={Boolean(busyAction)}
            className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-50"
          >
            Change Examples
          </button>
          <button
            onClick={() => void handleTransform('more_examples')}
            disabled={Boolean(busyAction)}
            className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-50"
          >
            Add Examples
          </button>
          <div className="h-5 w-px bg-slate-200 mx-1" />
          <button
            onClick={() => void handleGeneratePpt()}
            disabled={Boolean(busyAction)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-sky-50 border border-sky-200 text-[#0284C7] rounded-lg hover:bg-sky-100 cursor-pointer disabled:opacity-50"
          >
            {busyAction === 'ppt' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Presentation className="w-3.5 h-3.5" />}
            {ppt ? 'Regen PPT' : 'Generate PPT'}
          </button>
          <button
            onClick={() => void handleGenerateVideo()}
            disabled={Boolean(busyAction)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-orange-50 border border-orange-200 text-[#F15A29] rounded-lg hover:bg-orange-100 cursor-pointer disabled:opacity-50"
          >
            {busyAction === 'video' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Video className="w-3.5 h-3.5" />}
            {video ? 'Regen Script' : 'Video Script'}
          </button>
          <button
            onClick={() => void handleGenerateAssignment()}
            disabled={Boolean(busyAction)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg hover:bg-emerald-100 cursor-pointer disabled:opacity-50"
          >
            {busyAction === 'assignment' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ClipboardCheck className="w-3.5 h-3.5" />}
            {assignment ? 'Regen Assignment' : 'Assignment + Key'}
          </button>
          <button
            onClick={() => void handleQualityCheck()}
            disabled={Boolean(busyAction)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 text-[#0B1B4A] rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-50"
          >
            {busyAction === 'quality' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
            Quality Check
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {notice && (
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs px-4 py-2.5 rounded-lg">
              {notice}
            </div>
          )}
          {errorMsg && (
            <div className="bg-red-50 border border-red-200 text-red-800 text-xs px-4 py-2.5 rounded-lg">
              {errorMsg}
            </div>
          )}

          {/* Regenerate Selected Section */}
          <div className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-3">
            <span className="text-xs font-semibold text-[#0B1B4A]">Regenerate Section:</span>
            <select
              value={selectedSection}
              onChange={(e) => setSelectedSection(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
            >
              <option value="hook">Real-World Hook</option>
              <option value="story">Story / Situation</option>
              <option value="thinkingQuestion">Thinking Question</option>
              <option value="definition">Definition</option>
              <option value="simplerExplanation">Let's Make It Simpler</option>
              <option value="detailedExplanation">Detailed Explanation</option>
              <option value="analogy">Everyday Analogy</option>
            </select>
            <input
              type="text"
              value={sectionInstruction}
              onChange={(e) => setSectionInstruction(e.target.value)}
              placeholder="Optional note (e.g., use a cricket or kitchen example)"
              className="flex-1 min-w-[200px] px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
            />
            <button
              onClick={() => void handleTransform('regenerate_section')}
              disabled={Boolean(busyAction)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#0284C7] text-white rounded-lg hover:bg-sky-700 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Regenerate
            </button>
          </div>

          {/* Quality Check Report */}
          {quality && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display font-bold text-[#0B1B4A] text-sm">
                  Pre-Publish Quality Report
                </h3>
                <span className={`text-xs font-medium ${quality.overallReady ? 'text-emerald-700' : 'text-amber-700'}`}>
                  {quality.overallReady ? 'Ready to publish ✓' : 'Needs review'}
                </span>
              </div>
              <p className="text-xs text-slate-600">{quality.summary}</p>
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
                {quality.checks.map((c) => (
                  <div key={c.label} className="p-3 bg-[#F8FAFC] border border-slate-200 rounded-lg text-xs">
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
          {showVersions && (
            <div className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-4 space-y-2">
              <div className="text-xs font-semibold text-[#0B1B4A]">Saved Versions</div>
              {versions.length === 0 ? (
                <p className="text-xs text-slate-500">No historical snapshots saved yet.</p>
              ) : (
                <div className="divide-y divide-slate-200">
                  {versions.map((v) => (
                    <div key={v.id} className="py-2 flex items-center justify-between text-xs">
                      <div>
                        <strong className="text-[#0B1B4A]">Version {v.versionNumber}</strong> — {v.label} ({v.authorName || 'Staff'})
                      </div>
                      <button
                        onClick={() => {
                          setDraft((prev) => ({
                            ...prev,
                            title: v.title || prev.title,
                            hook: v.hook || prev.hook,
                            story: v.story || prev.story,
                            definition: v.definition || prev.definition,
                            detailedExplanation: v.detailedExplanation || prev.detailedExplanation,
                          }));
                          setNotice(`Loaded Version ${v.versionNumber} into editor. Save to apply.`);
                        }}
                        className="text-[#0284C7] font-medium hover:underline cursor-pointer"
                      >
                        Restore
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Manual Rich Section Editors */}
          <div className="grid md:grid-cols-12 gap-4">
            <div className="md:col-span-6">
              <label className="block text-xs font-semibold text-[#0B1B4A] mb-1">Lesson Title</label>
              <input
                type="text"
                value={draft.title}
                onChange={(e) => setDraft((prev) => ({ ...prev, title: e.target.value }))}
                className="w-full px-3.5 py-2 text-sm bg-[#F8FAFC] border border-slate-200 rounded-lg"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-[#0B1B4A] mb-1">Day Number</label>
              <input
                type="number"
                min={1}
                value={draft.dayNumber}
                onChange={(e) => setDraft((prev) => ({ ...prev, dayNumber: Number(e.target.value) || 1 }))}
                className="w-full px-3.5 py-2 text-sm bg-[#F8FAFC] border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
            <div className="md:col-span-4">
              <label className="block text-xs font-semibold text-[#0B1B4A] mb-1">Class Date & Timing</label>
              <input
                type="text"
                value={draft.scheduledDate || ''}
                onChange={(e) => setDraft((prev) => ({ ...prev, scheduledDate: e.target.value.slice(0, 80) }))}
                placeholder="e.g., Sat, 26 Dec 2026 · 4 PM–6 PM"
                className="w-full px-3.5 py-2 text-sm bg-[#F8FAFC] border border-slate-200 rounded-lg font-mono text-xs tabular-nums"
              />
            </div>
          </div>
          {textField('learningObjective', 'Learning Objective', 2)}
          {textField('hook', 'Step 1 — Real-World Hook (Never start with a definition!)', 2)}
          {textField('story', 'Step 2 — Story / Situation', 3)}
          {textField('thinkingQuestion', 'Step 3 — Thinking Question', 2)}
          {textField('conceptIntro', 'Step 4 — Connect to the Concept', 2)}
          {textField('definition', 'Step 5 — Simple Textbook-Quality Definition', 2)}
          {textField('detailedExplanation', 'Step 6 — Detailed Explanation', 5)}
          {textField('simplerExplanation', "Let's Make It Simpler (Secondary Explanation)", 2)}
          {textField('analogy', 'Everyday Analogy', 2)}

          {/* Asset Readiness Snapshot */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-4 border-t border-slate-100 text-xs">
            <div className="p-3 bg-[#F8FAFC] border border-slate-200 rounded-lg">
              <div className="font-semibold text-[#0B1B4A]">Practical Lab</div>
              <div className="text-slate-600 mt-1">
                {draft.practicalActivity ? draft.practicalActivity.title : 'Not generated yet'}
              </div>
            </div>
            <div className="p-3 bg-[#F8FAFC] border border-slate-200 rounded-lg">
              <div className="font-semibold text-[#0B1B4A]">Quick Quiz</div>
              <div className="text-slate-600 mt-1">
                {draft.quizQuestions?.length ? `${draft.quizQuestions.length} MCQ questions` : 'Not generated yet'}
              </div>
            </div>
            <div className="p-3 bg-[#F8FAFC] border border-slate-200 rounded-lg">
              <div className="font-semibold text-[#0B1B4A]">PPT Content</div>
              <div className="text-slate-600 mt-1">
                {ppt ? `${ppt.slides.length} slides ready` : 'Not generated yet'}
              </div>
            </div>
            <div className="p-3 bg-[#F8FAFC] border border-slate-200 rounded-lg">
              <div className="font-semibold text-[#0B1B4A]">Video Script</div>
              <div className="text-slate-600 mt-1">
                {video ? `${video.scenes.length} scenes · ${video.durationMinutes} min` : 'Not generated yet'}
              </div>
            </div>
            <div className="p-3 bg-[#F8FAFC] border border-slate-200 rounded-lg">
              <div className="font-semibold text-[#0B1B4A]">Assignment & Key</div>
              <div className="text-slate-600 mt-1">
                {assignment ? `Ready · ${answerKey?.answers?.length || 0} key items` : 'Not generated yet'}
              </div>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-slate-200 bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-500">
            Last saved version: v{draft.versionNumber} · Status: {draft.status}
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => void runAction('save', () => handleSaveManual(undefined, 'Teacher Edited'))}
              disabled={Boolean(busyAction)}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-white border border-slate-300 text-[#0B1B4A] text-sm font-medium rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-50"
            >
              {busyAction === 'save' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              Save Version
            </button>
            <button
              onClick={() => void handlePublish()}
              disabled={Boolean(busyAction)}
              className="inline-flex items-center gap-1.5 px-5 py-2 bg-[#0B1B4A] text-white text-sm font-semibold rounded-lg hover:bg-[#132866] cursor-pointer disabled:opacity-50"
            >
              {busyAction === 'publish' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              {draft.status === 'published' ? 'Re-Publish Updates' : 'Approve & Publish'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
