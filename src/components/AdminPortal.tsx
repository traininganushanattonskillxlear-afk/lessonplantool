import {
  Database,
  Download,
  Eye,
  Loader2,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  apiGenerateAssignment,
  apiGenerateLesson,
  apiGenerateVideo,
  apiGenerateWeeklyAssignment,
  downloadWeeklyWorksheetPdf,
} from '../lib/apiClient.ts';
import {
  adminUpdateUser,
  deleteClassLevel,
  deleteLesson,
  deleteSubject,
  deleteSyllabusRecord,
  logAuditEvent,
  saveAnswerKey,
  saveAssignment,
  saveClassLevel,
  saveLesson,
  saveSubject,
  saveVideoContent,
  saveWeeklyWorksheet,
} from '../lib/curriculumService.ts';
import { seedStarterCurriculum } from '../lib/seedData.ts';
import type {
  AuditLog,
  Chapter,
  ClassLevel,
  Lesson,
  StudentProgress,
  Subject,
  Syllabus,
  Topic,
  UserProfile,
  UserRole,
} from '../types/curriculum.ts';
import { LessonEditorModal } from './admin/LessonEditorModal.tsx';
import {
  SyllabusUploadPanel,
  type SyllabusCommitResult,
} from './admin/SyllabusUploadPanel.tsx';
import { LessonViewer, type LessonViewerTab } from './LessonViewer.tsx';

export type AdminNavKey =
  | 'overview'
  | 'daily_content'
  | 'syllabus'
  | 'classes_subjects'
  | 'users_reports'
  | 'audit_logs';

interface AdminPortalProps {
  activeNav: AdminNavKey;
  onChangeNav: (key: AdminNavKey) => void;
  actor: UserProfile;
  isAdmin: boolean;
  classes: ClassLevel[];
  subjects: Subject[];
  syllabi: Syllabus[];
  chapters: Chapter[];
  topics: Topic[];
  lessons: Lesson[];
  users: UserProfile[];
  allProgress: StudentProgress[];
  auditLogs: AuditLog[];
  onRefreshAll: () => Promise<void>;
}

export function AdminPortal({
  activeNav,
  onChangeNav,
  actor,
  isAdmin,
  classes,
  subjects,
  syllabi,
  chapters,
  topics,
  lessons,
  users,
  allProgress,
  auditLogs,
  onRefreshAll,
}: AdminPortalProps) {
  const adminStoreKey = `skillx_admin_view_${actor.uid}`;
  const readAdminState = () => {
    try {
      const raw = localStorage.getItem(adminStoreKey);
      return raw ? (JSON.parse(raw) as Partial<{ filterClassId: string; filterStatus: string; previewLessonId: string | null; previewLessonTab: LessonViewerTab }>) : {};
    } catch {
      return {};
    }
  };
  const savedAdmin = useMemo(() => readAdminState(), [adminStoreKey]);

  const [filterClassId, setFilterClassId] = useState(savedAdmin.filterClassId || 'all');
  const [filterStatus, setFilterStatus] = useState(savedAdmin.filterStatus || 'all');
  const [previewLessonId, setPreviewLessonId] = useState<string | null>(savedAdmin.previewLessonId || null);
  const [previewLessonTab, setPreviewLessonTab] = useState<LessonViewerTab>(savedAdmin.previewLessonTab || 'all');
  const [editingLesson, setEditingLesson] = useState<Lesson | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [batchPreparing, setBatchPreparing] = useState(false);
  const [batchStatus, setBatchStatus] = useState('');
  const [weeklyGenerating, setWeeklyGenerating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(
        adminStoreKey,
        JSON.stringify({ filterClassId, filterStatus, previewLessonId, previewLessonTab })
      );
    } catch {
      // ignore storage errors
    }
  }, [adminStoreKey, filterClassId, filterStatus, previewLessonId, previewLessonTab]);

  // Add Day form
  const [showAddDay, setShowAddDay] = useState(false);
  const [newDayTitle, setNewDayTitle] = useState('');
  const [newDayNum, setNewDayNum] = useState(1);
  const [newDayClassId, setNewDayClassId] = useState(classes[0]?.id || 'class_4');
  const [newDaySubjectId, setNewDaySubjectId] = useState('');

  // Add Class / Subject forms
  const [newClassName, setNewClassName] = useState('');
  const [newGradeNum, setNewGradeNum] = useState(10);
  const [newSubjectName, setNewSubjectName] = useState('');
  const [newSubjectClassId, setNewSubjectClassId] = useState(classes[0]?.id || 'class_4');

  const students = users.filter((u) => u.role === 'student');
  const teachers = users.filter((u) => u.role === 'teacher' || u.role === 'admin' || u.role === 'super_admin');
  const publishedCount = lessons.filter((l) => l.status === 'published').length;
  const draftCount = lessons.filter((l) => l.status !== 'published').length;
  const assignmentReadyCount = lessons.filter((l) => l.assignmentStatus === 'ready').length;
  const completionPct =
    allProgress.length > 0
      ? Math.round((allProgress.filter((p) => p.theoryCompleted).length / allProgress.length) * 100)
      : 0;

  const chartData = useMemo(
    () =>
      classes.map((cls) => ({
        name: cls.className,
        Published: lessons.filter((l) => l.classId === cls.id && l.status === 'published').length,
        Draft: lessons.filter((l) => l.classId === cls.id && l.status !== 'published').length,
      })),
    [classes, lessons]
  );

  const filteredLessons = useMemo(
    () =>
      lessons
        .filter((l) => (filterClassId === 'all' ? true : l.classId === filterClassId))
        .filter((l) => (filterStatus === 'all' ? true : l.status === filterStatus))
        .sort((a, b) => a.dayNumber - b.dayNumber),
    [lessons, filterClassId, filterStatus]
  );

  const handleSeed = async () => {
    setSeeding(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      await seedStarterCurriculum({ uid: actor.uid, name: actor.name });
      await logAuditEvent({
        actorId: actor.uid,
        actorName: actor.name,
        action: 'seed_curriculum',
        targetType: 'system',
        targetId: 'starter',
        summary: 'Seeded Classes 4–9, core subjects, and published starter lessons.',
      });
      await onRefreshAll();
      setNotice('Starter Classes 4–9, subjects, and sample published lessons loaded!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to seed starter data.');
    } finally {
      setSeeding(false);
    }
  };

  const handleCreateDay = async () => {
    const chosenSubId =
      newDaySubjectId || subjects.find((s) => s.classId === newDayClassId)?.id || subjects[0]?.id;
    if (!newDayTitle.trim() || !chosenSubId) {
      setErrorMsg('Enter a topic title and select a class/subject.');
      return;
    }
    const chId =
      chapters.find((c) => c.classId === newDayClassId && c.subjectId === chosenSubId)?.id ||
      chapters[0]?.id ||
      'chap_manual';
    try {
      await saveLesson({
        classId: newDayClassId,
        subjectId: chosenSubId,
        chapterId: chId,
        chapterName: chapters.find((c) => c.id === chId)?.chapterName || 'Custom Chapter',
        topicName: newDayTitle.trim(),
        dayNumber: Number(newDayNum) || 1,
        title: newDayTitle.trim(),
        status: 'draft',
        pptStatus: 'pending',
        videoStatus: 'pending',
        assignmentStatus: 'pending',
        versionNumber: 1,
        updatedBy: actor.uid,
        updatedByName: actor.name,
      });
      setNewDayTitle('');
      setShowAddDay(false);
      await onRefreshAll();
      setNotice('Added new day to the curriculum. Click Edit to generate AI content.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create day.');
    }
  };

  const handleAddClass = async () => {
    if (!newClassName.trim()) return;
    try {
      await saveClassLevel({
        className: newClassName.trim(),
        gradeNumber: newGradeNum,
        difficultyTier: 'Custom',
        isActive: true,
        orderIndex: classes.length + 1,
      });
      setNewClassName('');
      await onRefreshAll();
      setNotice('Added new class level.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to add class.');
    }
  };

  const handleAddSubject = async () => {
    if (!newSubjectName.trim() || !newSubjectClassId) return;
    try {
      await saveSubject({
        subjectName: newSubjectName.trim(),
        classId: newSubjectClassId,
        isActive: true,
        orderIndex: subjects.length + 1,
      });
      setNewSubjectName('');
      await onRefreshAll();
      setNotice('Added new subject.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to add subject.');
    }
  };

  const handleRoleChange = async (uid: string, nextRole: UserRole) => {
    try {
      await adminUpdateUser(uid, { role: nextRole });
      await logAuditEvent({
        actorId: actor.uid,
        actorName: actor.name,
        action: 'role_changed',
        targetType: 'user',
        targetId: uid,
        summary: `Updated user role to ${nextRole}`,
      });
      await onRefreshAll();
      setNotice('User role updated.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update role.');
    }
  };

  const handleSyllabusCommitted = async (result?: SyllabusCommitResult) => {
    await onRefreshAll();
    if (result?.syllabusId) {
      setFilterClassId(result.classId);
      setFilterStatus('all');
      if (result.firstLessonId) {
        setPreviewLessonId(result.firstLessonId);
        setPreviewLessonTab('all');
      }
      onChangeNav('daily_content');
      setNotice('Syllabus saved permanently! Opened Day 1 — Theory, Practical, Quiz, Video Script & Assignment are ready.');
    }
  };

  const handlePreparePendingDays = async () => {
    const pending = filteredLessons
      .filter((l) => !l.hook || !l.practicalActivity || !l.quizQuestions?.length || l.videoStatus !== 'ready')
      .slice(0, 5);
    if (!pending.length) {
      setNotice('All visible days already have Theory, Practical, Quiz & Video Script prepared!');
      return;
    }
    setBatchPreparing(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      let done = 0;
      for (const l of pending) {
        setBatchStatus(`Preparing Day ${l.dayNumber}: ${l.title} (${done + 1}/${pending.length})...`);
        const clsName = classes.find((c) => c.id === l.classId)?.className || 'Class 4';
        const subName = subjects.find((s) => s.id === l.subjectId)?.subjectName || 'Artificial Intelligence';
        const sylCtx = syllabi.find((s) => s.id === l.syllabusId)?.extractedSummary || '';
        const { lesson: generated } = await apiGenerateLesson({
          className: clsName,
          subjectName: subName,
          syllabusContext: sylCtx,
          chapterName: l.chapterName || 'Chapter',
          dayNumber: l.dayNumber,
          topicName: l.topicName || l.title,
          subtopic: l.subtopic || l.title,
          learningObjective: l.learningObjective,
        });
        const merged = { ...l, ...generated };
        const [assignPacket, videoPacket] = await Promise.all([
          apiGenerateAssignment({
            className: clsName,
            subjectName: subName,
            lesson: merged as unknown as Record<string, unknown>,
          }),
          apiGenerateVideo({
            className: clsName,
            subjectName: subName,
            lesson: merged as unknown as Record<string, unknown>,
          }),
        ]);
        const assignRes = assignPacket.result;
        const vidRes = videoPacket.video;
        await Promise.all([
          saveAssignment({
            lessonId: l.id,
            classId: l.classId,
            status: l.status === 'published' ? 'published' : 'ready',
            difficulty: assignRes.difficulty,
            remember: assignRes.remember,
            understand: assignRes.understand,
            apply: assignRes.apply,
            think: assignRes.think,
            creativeActivity: assignRes.creativeActivity,
          }),
          saveAnswerKey({
            lessonId: l.id,
            answers: assignRes.answers,
            gradingNotes: assignRes.gradingNotes,
          }),
          saveVideoContent({
            lessonId: l.id,
            classId: l.classId,
            durationMinutes: vidRes.durationMinutes,
            voiceoverTone: vidRes.voiceoverTone,
            status: l.status === 'published' ? 'published' : 'ready',
            scenes: vidRes.scenes,
          }),
          saveLesson(
            {
              ...merged,
              classId: l.classId,
              subjectId: l.subjectId,
              chapterId: l.chapterId,
              dayNumber: l.dayNumber,
              title: String(merged.title || l.title),
              status: l.status === 'published' ? 'published' : 'ready',
              assignmentStatus: 'ready',
              videoStatus: 'ready',
              versionNumber: (l.versionNumber || 1) + 1,
              updatedBy: actor.uid,
              updatedByName: actor.name,
            },
            l.id,
            { label: 'Batch Prepared Bundle', authorId: actor.uid, authorName: actor.name }
          ),
        ]);
        done += 1;
      }
      await onRefreshAll();
      setNotice(`Prepared Theory, Practical, Quiz, Video Script & Assignment for ${done} day${done === 1 ? '' : 's'}!`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Batch preparation stopped early.');
      await onRefreshAll();
    } finally {
      setBatchPreparing(false);
      setBatchStatus('');
    }
  };

  const handleDownloadWeeklyWorksheet = async () => {
    if (!filteredLessons.length) {
      setErrorMsg('No lessons available to build a weekly worksheet.');
      return;
    }
    setWeeklyGenerating(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const firstLesson = filteredLessons[0];
      const weekLessons = filteredLessons
        .filter((l) => l.classId === firstLesson.classId && l.subjectId === firstLesson.subjectId)
        .sort((a, b) => a.dayNumber - b.dayNumber)
        .slice(0, 2);
      const selected = weekLessons.length ? weekLessons : [firstLesson];
      const clsName = classes.find((c) => c.id === selected[0].classId)?.className || 'Class 4';
      const subName = subjects.find((s) => s.id === selected[0].subjectId)?.subjectName || 'Artificial Intelligence';
      const dayNums = selected.map((l) => l.dayNumber);
      const weekLabel =
        dayNums.length > 1
          ? `Week 1 · Days ${dayNums[0]}–${dayNums[dayNums.length - 1]}`
          : `Week 1 · Day ${dayNums[0]}`;
      const { worksheet } = await apiGenerateWeeklyAssignment({
        className: clsName,
        subjectName: subName,
        weekLabel,
        lessons: selected,
      });
      await saveWeeklyWorksheet({
        lessonId: selected[0].id,
        classId: selected[0].classId,
        status: selected[0].status === 'published' ? 'published' : 'ready',
        worksheet,
      });
      await downloadWeeklyWorksheetPdf(worksheet, clsName, subName);
      setNotice(`Saved to cloud & downloaded questions-only Sunday Weekly PDF (${worksheet.weekLabel})!`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to generate Sunday Weekly PDF.');
    } finally {
      setWeeklyGenerating(false);
    }
  };

  const previewLesson = previewLessonId ? lessons.find((l) => l.id === previewLessonId) : null;

  return (
    <div className="space-y-6">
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

      {/* OVERVIEW */}
      {activeNav === 'overview' && (
        <div className="space-y-6">
          {isAdmin && classes.length === 0 && (
            <div className="bg-[#0B1B4A] text-white rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-bold mb-1">Welcome to NATTON SkillX Junior</h2>
                <p className="text-sm text-slate-300">
                  Initialize Classes 4–9, core subjects, and complete sample published AI lessons (with PPT decks, video scripts, and hidden answer keys) in one click.
                </p>
              </div>
              <button
                onClick={() => void handleSeed()}
                disabled={seeding}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#00A8E8] text-[#06102E] text-sm font-semibold rounded-lg hover:bg-sky-300 cursor-pointer disabled:opacity-60"
              >
                {seeding ? <Loader2 className="w-4 h-4 animate-spin" /> : <Database className="w-4 h-4" />}
                {seeding ? 'Loading Starter Data...' : 'Load Starter Classes 4–9'}
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Total Classes', val: classes.length, dot: 'bg-[#0B1B4A]' },
              { label: 'Total Subjects', val: subjects.length, dot: 'bg-[#00A8E8]' },
              { label: 'Chapters', val: chapters.length, dot: 'bg-[#F15A29]' },
              { label: 'Topics', val: topics.length, dot: 'bg-[#7CB518]' },
              { label: 'Total Lessons', val: lessons.length, dot: 'bg-[#0B1B4A]' },
              { label: 'Published Lessons', val: publishedCount, dot: 'bg-[#7CB518]' },
              { label: 'Draft Lessons', val: draftCount, dot: 'bg-[#FBB03B]' },
              { label: 'Assignments Ready', val: assignmentReadyCount, dot: 'bg-[#00A8E8]' },
              { label: 'Students', val: students.length, dot: 'bg-[#0284C7]' },
              { label: 'Teachers & Admins', val: teachers.length, dot: 'bg-[#F15A29]' },
              { label: 'Uploaded Syllabi', val: syllabi.length, dot: 'bg-[#0B1B4A]' },
              { label: 'Lesson Completion', val: `${completionPct}%`, dot: 'bg-[#7CB518]' },
            ].map((kpi) => (
              <div key={kpi.label} className="bg-white border border-slate-200/80 rounded-xl overflow-hidden">
                <div className={`h-1 w-full ${kpi.dot}`} />
                <div className="p-5">
                  <div className="text-xs text-slate-500 mb-1">{kpi.label}</div>
                  <div className="font-display text-2xl font-bold text-[#0B1B4A] tabular-nums">{kpi.val}</div>
                </div>
              </div>
            ))}
          </div>

          <div className="bg-white border border-slate-200/80 rounded-2xl p-6">
            <h3 className="font-display text-base font-bold text-[#0B1B4A] mb-4">
              Lessons by Class (Published vs Draft)
            </h3>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#475569' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#475569' }} />
                  <Tooltip />
                  <Bar dataKey="Published" fill="#0B1B4A" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Draft" fill="#00A8E8" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* DAILY CONTENT MATRIX */}
      {activeNav === 'daily_content' && previewLesson && (
        <LessonViewer
          lesson={previewLesson}
          classNameLabel={classes.find((c) => c.id === previewLesson.classId)?.className || 'Class 4'}
          subjectNameLabel={subjects.find((s) => s.id === previewLesson.subjectId)?.subjectName || 'Artificial Intelligence'}
          syllabusContext={syllabi.find((s) => s.id === previewLesson.syllabusId)?.extractedSummary || ''}
          chapterLessons={lessons.filter(
            (l) => l.subjectId === previewLesson.subjectId && l.chapterId === previewLesson.chapterId
          )}
          allSubjectLessons={lessons.filter(
            (l) => l.classId === previewLesson.classId && l.subjectId === previewLesson.subjectId
          )}
          onSelectLesson={(lessonId, nextTab) => {
            setPreviewLessonTab(nextTab || 'all');
            setPreviewLessonId(lessonId);
          }}
          actorName={actor.name}
          totalDaysInSubject={lessons.filter((l) => l.subjectId === previewLesson.subjectId).length || 1}
          completedDaysCount={0}
          progress={allProgress.find((p) => p.studentId === actor.uid && p.lessonId === previewLesson.id) || null}
          studentId={actor.uid}
          isStaff={true}
          initialTab={previewLessonTab}
          onTabChange={setPreviewLessonTab}
          onBack={() => setPreviewLessonId(null)}
          onOpenEditor={() => setEditingLesson(previewLesson)}
          onProgressUpdated={() => void onRefreshAll()}
        />
      )}

      {activeNav === 'daily_content' && !previewLesson && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={filterClassId}
                onChange={(e) => setFilterClassId(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-[#F8FAFC]"
              >
                <option value="all">All Classes</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>{c.className}</option>
                ))}
              </select>
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-[#F8FAFC]"
              >
                <option value="all">All Statuses</option>
                <option value="published">Published</option>
                <option value="ready">Ready</option>
                <option value="draft">Draft</option>
                <option value="updated">Updated</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => void handleDownloadWeeklyWorksheet()}
                disabled={weeklyGenerating || batchPreparing || filteredLessons.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-200 text-[#0B1B4A] text-xs font-semibold rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-50"
              >
                {weeklyGenerating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                {weeklyGenerating ? 'Building PDF...' : 'Sunday Weekly PDF'}
              </button>
              <button
                onClick={() => void handlePreparePendingDays()}
                disabled={batchPreparing || weeklyGenerating || filteredLessons.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-sky-50 border border-sky-200 text-[#0284C7] text-xs font-semibold rounded-lg hover:bg-sky-100 cursor-pointer disabled:opacity-50"
              >
                {batchPreparing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                {batchPreparing ? batchStatus || 'Preparing...' : 'Prepare Pending Days'}
              </button>
              <button
                onClick={() => setShowAddDay((v) => !v)}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B1B4A] text-white text-xs font-medium rounded-lg hover:bg-[#132866] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Day
              </button>
            </div>
          </div>

          {showAddDay && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 grid sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-2">
                <label className="block text-xs text-slate-500 mb-1">Day #</label>
                <input
                  type="number"
                  min={1}
                  value={newDayNum}
                  onChange={(e) => setNewDayNum(Number(e.target.value) || 1)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-slate-500 mb-1">Class</label>
                <select
                  value={newDayClassId}
                  onChange={(e) => setNewDayClassId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                >
                  {classes.map((c) => <option key={c.id} value={c.id}>{c.className}</option>)}
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className="block text-xs text-slate-500 mb-1">Subject</label>
                <select
                  value={newDaySubjectId}
                  onChange={(e) => setNewDaySubjectId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                >
                  {subjects.filter((s) => s.classId === newDayClassId).map((s) => (
                    <option key={s.id} value={s.id}>{s.subjectName}</option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className="block text-xs text-slate-500 mb-1">Topic Title</label>
                <input
                  type="text"
                  value={newDayTitle}
                  onChange={(e) => setNewDayTitle(e.target.value)}
                  placeholder="e.g., How AI Sees Pictures"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  onClick={() => void handleCreateDay()}
                  className="w-full px-4 py-2 bg-[#0B1B4A] text-white text-sm font-medium rounded-lg cursor-pointer"
                >
                  Create
                </button>
              </div>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-[#F8FAFC] text-xs text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-5 py-3 font-medium">Day</th>
                    <th className="px-5 py-3 font-medium">Schedule</th>
                    <th className="px-5 py-3 font-medium">Chapter</th>
                    <th className="px-5 py-3 font-medium">Topic</th>
                    <th className="px-5 py-3 font-medium">Theory</th>
                    <th className="px-5 py-3 font-medium">Practical</th>
                    <th className="px-5 py-3 font-medium">Quiz</th>
                    <th className="px-5 py-3 font-medium">Video</th>
                    <th className="px-5 py-3 font-medium">Assignment</th>
                    <th className="px-5 py-3 font-medium">Status</th>
                    <th className="px-5 py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredLessons.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="px-5 py-10 text-center text-slate-500">
                        No lessons match your filters. Upload a syllabus or add a day to get started.
                      </td>
                    </tr>
                  ) : (
                    filteredLessons.map((l) => (
                      <tr key={l.id} className="hover:bg-slate-50">
                        <td className="px-5 py-3 font-mono text-xs font-medium text-[#0284C7] tabular-nums">
                          {l.dayNumber}
                        </td>
                        <td className="px-5 py-3 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                          {l.scheduledDate || 'Unscheduled'}
                        </td>
                        <td className="px-5 py-3 text-xs text-slate-600 max-w-[150px] truncate">
                          {l.chapterName || '—'}
                        </td>
                        <td className="px-5 py-3 font-medium text-[#0B1B4A] max-w-[200px] truncate">
                          <button
                            type="button"
                            onClick={() => {
                              setPreviewLessonTab('all');
                              setPreviewLessonId(l.id);
                            }}
                            className="text-left hover:text-[#0284C7] hover:underline truncate max-w-full cursor-pointer"
                            title="Open complete lesson page"
                          >
                            {l.title}
                          </button>
                        </td>
                        <td className={`px-5 py-3 text-xs ${l.hook ? 'text-emerald-700 font-medium' : 'text-slate-400'}`}>
                          {l.hook ? 'Ready' : 'Pending'}
                        </td>
                        <td className={`px-5 py-3 text-xs ${l.practicalActivity ? 'text-emerald-700 font-medium' : 'text-slate-400'}`}>
                          {l.practicalActivity ? 'Ready' : 'Pending'}
                        </td>
                        <td className={`px-5 py-3 text-xs ${l.quizQuestions?.length ? 'text-emerald-700 font-medium' : 'text-slate-400'}`}>
                          {l.quizQuestions?.length ? `${l.quizQuestions.length} Qs` : 'Pending'}
                        </td>
                        <td className={`px-5 py-3 text-xs ${l.videoStatus === 'ready' ? 'text-emerald-700 font-medium' : 'text-slate-400'}`}>
                          {l.videoStatus === 'ready' ? 'Ready' : 'Pending'}
                        </td>
                        <td className={`px-5 py-3 text-xs ${l.assignmentStatus === 'ready' ? 'text-emerald-700 font-medium' : 'text-slate-400'}`}>
                          {l.assignmentStatus === 'ready' ? 'Ready' : 'Pending'}
                        </td>
                        <td className="px-5 py-3 text-xs font-medium capitalize text-slate-700">
                          {l.status}
                        </td>
                        <td className="px-5 py-3 text-right whitespace-nowrap">
                          <button
                            onClick={() => {
                              setPreviewLessonTab('all');
                              setPreviewLessonId(l.id);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-[#0B1B4A] text-white rounded-md hover:bg-[#132866] mr-1.5 cursor-pointer"
                          >
                            <Eye className="w-3 h-3" />
                            View
                          </button>
                          <button
                            onClick={() => setEditingLesson(l)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#0B1B4A] border border-slate-200 rounded-md hover:bg-slate-100 mr-1.5 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                            Edit
                          </button>
                          {isAdmin && (
                            <button
                              onClick={() => void deleteLesson(l.id).then(onRefreshAll)}
                              className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                              aria-label="Delete lesson"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SYLLABUS MANAGER */}
      {activeNav === 'syllabus' && (
        <div className="space-y-6">
          <SyllabusUploadPanel
            classes={classes}
            subjects={subjects}
            actor={actor}
            onCommitted={(res) => void handleSyllabusCommitted(res)}
          />
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100">
              <h3 className="font-display font-bold text-[#0B1B4A]">Uploaded Syllabi ({syllabi.length})</h3>
            </div>
            <div className="divide-y divide-slate-100">
              {syllabi.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">No syllabi uploaded yet.</div>
              ) : (
                syllabi.map((s) => (
                  <div key={s.id} className="px-6 py-4 flex items-center justify-between gap-4 text-sm">
                    <div>
                      <div className="font-semibold text-[#0B1B4A]">{s.fileName}</div>
                      <div className="text-xs text-slate-500">
                        {s.fileType} · {s.academicYear} · {s.totalChapters ?? 0} chapters · {s.totalDays ?? 0} days
                      </div>
                    </div>
                    {isAdmin && (
                      <button
                        onClick={() => void deleteSyllabusRecord(s.id).then(onRefreshAll)}
                        className="p-2 text-slate-400 hover:text-red-600 cursor-pointer"
                        aria-label="Delete syllabus"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* CLASSES & SUBJECTS */}
      {activeNav === 'classes_subjects' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-[#0B1B4A]">Classes ({classes.length})</h2>
            {isAdmin && (
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newClassName}
                  onChange={(e) => setNewClassName(e.target.value)}
                  placeholder="e.g., Class 10"
                  className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={newGradeNum}
                  onChange={(e) => setNewGradeNum(Number(e.target.value) || 10)}
                  className="w-20 px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
                />
                <button
                  onClick={() => void handleAddClass()}
                  className="px-4 py-2 bg-[#0B1B4A] text-white text-sm font-medium rounded-lg cursor-pointer"
                >
                  Add
                </button>
              </div>
            )}
            <div className="divide-y divide-slate-100">
              {classes.map((c) => (
                <div key={c.id} className="py-3 flex items-center justify-between text-sm">
                  <div>
                    <div className="font-semibold text-[#0B1B4A]">{c.className}</div>
                    <div className="text-xs text-slate-500">{c.difficultyTier}</div>
                  </div>
                  {isAdmin && (
                    <button
                      onClick={() => void deleteClassLevel(c.id).then(onRefreshAll)}
                      className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                      aria-label={`Delete ${c.className}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-[#0B1B4A]">Subjects ({subjects.length})</h2>
            {isAdmin && (
              <div className="flex flex-wrap gap-2">
                <select
                  value={newSubjectClassId}
                  onChange={(e) => setNewSubjectClassId(e.target.value)}
                  className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
                >
                  {classes.map((c) => <option key={c.id} value={c.id}>{c.className}</option>)}
                </select>
                <input
                  type="text"
                  value={newSubjectName}
                  onChange={(e) => setNewSubjectName(e.target.value)}
                  placeholder="e.g., Robotics"
                  className="flex-1 min-w-[140px] px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
                <button
                  onClick={() => void handleAddSubject()}
                  className="px-4 py-2 bg-[#0B1B4A] text-white text-sm font-medium rounded-lg cursor-pointer"
                >
                  Add
                </button>
              </div>
            )}
            <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
              {subjects.map((s) => (
                <div key={s.id} className="py-3 flex items-center justify-between text-sm">
                  <div>
                    <div className="font-semibold text-[#0B1B4A]">{s.subjectName}</div>
                    <div className="text-xs text-slate-500">
                      {classes.find((c) => c.id === s.classId)?.className || s.classId}
                    </div>
                  </div>
                  {isAdmin && (
                    <button
                      onClick={() => void deleteSubject(s.id).then(onRefreshAll)}
                      className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                      aria-label={`Delete ${s.subjectName}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* USERS & REPORTS */}
      {activeNav === 'users_reports' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100">
            <h2 className="font-display text-lg font-bold text-[#0B1B4A]">
              Users & Student Progress ({users.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#F8FAFC] text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3 font-medium">Name</th>
                  <th className="px-6 py-3 font-medium">Email</th>
                  <th className="px-6 py-3 font-medium">Class</th>
                  <th className="px-6 py-3 font-medium">Lessons Done</th>
                  <th className="px-6 py-3 font-medium">Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => {
                  const done = allProgress.filter((p) => p.studentId === u.uid && p.theoryCompleted).length;
                  return (
                    <tr key={u.uid} className="hover:bg-slate-50">
                      <td className="px-6 py-3 font-medium text-[#0B1B4A]">{u.name}</td>
                      <td className="px-6 py-3 text-xs text-slate-600">{u.email}</td>
                      <td className="px-6 py-3 text-xs">{classes.find((c) => c.id === u.classId)?.className || '—'}</td>
                      <td className="px-6 py-3 font-mono text-xs tabular-nums">{done}</td>
                      <td className="px-6 py-3">
                        {isAdmin && u.uid !== actor.uid ? (
                          <select
                            value={u.role}
                            onChange={(e) => void handleRoleChange(u.uid, e.target.value as UserRole)}
                            className="px-2.5 py-1 text-xs border border-slate-200 rounded-md bg-[#F8FAFC]"
                          >
                            <option value="student">Student</option>
                            <option value="teacher">Teacher</option>
                            <option value="admin">Admin</option>
                            <option value="super_admin">Super Admin</option>
                          </select>
                        ) : (
                          <span className="text-xs font-medium capitalize text-slate-700">
                            {u.role.replace('_', ' ')}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* AUDIT LOGS */}
      {activeNav === 'audit_logs' && (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100">
            <h2 className="font-display text-lg font-bold text-[#0B1B4A]">Activity Audit Logs</h2>
          </div>
          <div className="divide-y divide-slate-100">
            {auditLogs.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">No audit entries recorded yet.</div>
            ) : (
              auditLogs.map((log) => (
                <div key={log.id} className="px-6 py-3.5 flex items-center justify-between gap-4 text-sm">
                  <div>
                    <div className="font-medium text-[#0B1B4A]">{log.summary}</div>
                    <div className="text-xs text-slate-500">
                      {log.actorName} · {log.action} · {log.targetType}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Lesson Editor Modal */}
      {editingLesson && (
        <LessonEditorModal
          lesson={editingLesson}
          classNameLabel={classes.find((c) => c.id === editingLesson.classId)?.className || 'Class 4'}
          subjectNameLabel={subjects.find((s) => s.id === editingLesson.subjectId)?.subjectName || 'AI'}
          syllabusContext={syllabi.find((s) => s.id === editingLesson.syllabusId)?.extractedSummary || ''}
          actor={actor}
          onClose={() => setEditingLesson(null)}
          onSaved={() => void onRefreshAll()}
        />
      )}
    </div>
  );
}
