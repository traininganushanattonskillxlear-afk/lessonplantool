import { CalendarClock, CheckCircle2, Database, FileUp, Loader2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  apiAnalyzeSyllabus,
  apiGenerateAssignment,
  apiGenerateLesson,
  apiGenerateVideo,
  fileToBase64,
} from '../../lib/apiClient.ts';
import {
  createSyllabusRecord,
  logAuditEvent,
  saveAnswerKey,
  saveAssignment,
  saveChapter,
  saveClassLevel,
  saveLesson,
  saveSubject,
  saveTopic,
  saveVideoContent,
} from '../../lib/curriculumService.ts';
import { seedStarterCurriculum } from '../../lib/seedData.ts';
import type {
  ClassLevel,
  Subject,
  SyllabusAnalysisResult,
  UserProfile,
} from '../../types/curriculum.ts';

export interface SyllabusCommitResult {
  syllabusId: string;
  classId: string;
  subjectId: string;
  firstLessonId?: string;
}

interface SyllabusUploadPanelProps {
  classes: ClassLevel[];
  subjects: Subject[];
  actor: UserProfile;
  onCommitted: (result?: SyllabusCommitResult) => void;
}

const WEEKDAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;

const PREFS_KEY = 'skillx_syllabus_upload_prefs_v1';

function readSavedPrefs(): Partial<{
  customClassName: string;
  customSubjectName: string;
  academicYear: string;
  classDays: string[];
  startTime: string;
  endTime: string;
  startDate: string;
}> {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function getUpcomingSaturdayIso(): string {
  const now = new Date();
  const diff = (6 - now.getDay() + 7) % 7;
  now.setDate(now.getDate() + diff);
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function SyllabusUploadPanel({
  classes,
  subjects,
  actor,
  onCommitted,
}: SyllabusUploadPanelProps) {
  const savedPrefs = useMemo(() => readSavedPrefs(), []);

  const [classId, setClassId] = useState(classes[0]?.id || '');
  const effectiveClassId = classes.some((c) => c.id === classId)
    ? classId
    : classes[0]?.id || '';

  const filteredSubjects = subjects.filter((s) => s.classId === effectiveClassId);
  const [subjectId, setSubjectId] = useState('');
  const effectiveSubjectId = filteredSubjects.some((s) => s.id === subjectId)
    ? subjectId
    : filteredSubjects[0]?.id || '';

  // Inline fallback names when classes/subjects are not created yet
  const [customClassName, setCustomClassName] = useState(savedPrefs.customClassName || 'Class 4');
  const [customSubjectName, setCustomSubjectName] = useState(
    savedPrefs.customSubjectName || 'Artificial Intelligence'
  );

  const [academicYear, setAcademicYear] = useState(savedPrefs.academicYear || '2026–2027');
  const [classDays, setClassDays] = useState<string[]>(
    savedPrefs.classDays?.length ? savedPrefs.classDays : ['Saturday', 'Sunday']
  );
  const [startTime, setStartTime] = useState(savedPrefs.startTime || '16:00');
  const [endTime, setEndTime] = useState(savedPrefs.endTime || '18:00');
  const [startDate, setStartDate] = useState(savedPrefs.startDate || getUpcomingSaturdayIso());
  const [targetDays, setTargetDays] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeStatus, setAnalyzeStatus] = useState('');
  const [committing, setCommitting] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [extractedMeta, setExtractedMeta] = useState<{
    fileType: string;
    extractedContent: string;
    analysis: SyllabusAnalysisResult;
  } | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(
        PREFS_KEY,
        JSON.stringify({
          customClassName,
          customSubjectName,
          academicYear,
          classDays,
          startTime,
          endTime,
          startDate,
        })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [customClassName, customSubjectName, academicYear, classDays, startTime, endTime, startDate]);

  const sessionHours = useMemo(() => {
    const [sh, sm] = startTime.split(':').map(Number);
    const [eh, em] = endTime.split(':').map(Number);
    if (Number.isNaN(sh) || Number.isNaN(eh)) return 2;
    const diff = eh * 60 + em - (sh * 60 + sm);
    return diff > 0 ? Math.round((diff / 60) * 10) / 10 : 2;
  }, [startTime, endTime]);

  const hoursPerWeek = Math.max(1, Math.round(classDays.length * sessionHours));

  const selectedClass = classes.find((c) => c.id === effectiveClassId);
  const selectedSubject = filteredSubjects.find((s) => s.id === effectiveSubjectId);

  const activeClassName = selectedClass?.className || customClassName.trim() || 'Class 4';
  const activeSubjectName =
    selectedSubject?.subjectName || customSubjectName.trim() || 'Artificial Intelligence';

  const toggleDay = (day: string) => {
    setClassDays((prev) =>
      prev.includes(day)
        ? prev.length > 1
          ? prev.filter((d) => d !== day)
          : prev
        : [...prev, day]
    );
  };

  const handleQuickSeed = async () => {
    setSeeding(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      await seedStarterCurriculum({ uid: actor.uid, name: actor.name });
      onCommitted();
      setNotice('Classes 4–9 and core subjects loaded! Click Analyze Syllabus & Plan Days now.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not load starter classes.');
    } finally {
      setSeeding(false);
    }
  };

  const persistAnalysisToDatabase = async (
    meta: { fileType: string; extractedContent: string; analysis: SyllabusAnalysisResult },
    fileName: string,
    prepareFirstDay: boolean
  ): Promise<SyllabusCommitResult> => {
    // Auto-create Class or Subject if they didn't exist yet
    let targetClassId = selectedClass?.id || '';
    if (!targetClassId) {
      const gradeMatch = activeClassName.match(/\d+/);
      targetClassId = await saveClassLevel({
        className: activeClassName,
        gradeNumber: gradeMatch ? Number(gradeMatch[0]) : 4,
        difficultyTier: 'Curriculum Track',
        isActive: true,
        orderIndex: classes.length + 1,
      });
    }

    let targetSubjectId = selectedSubject?.id || '';
    if (!targetSubjectId) {
      targetSubjectId = await saveSubject({
        subjectName: activeSubjectName,
        classId: targetClassId,
        isActive: true,
        orderIndex: subjects.length + 1,
      });
    }

    const { analysis, fileType, extractedContent } = meta;
    const sylId = await createSyllabusRecord({
      classId: targetClassId,
      subjectId: targetSubjectId,
      academicYear: analysis.academicYear || academicYear,
      board: analysis.board || 'School Curriculum',
      fileName,
      fileType,
      extractedSummary: analysis.extractedSummary,
      extractedContent,
      totalChapters: analysis.chapters.length,
      totalTopics: analysis.chapters.reduce((sum, ch) => sum + ch.topics.length, 0),
      totalDays: analysis.dayWisePlan.length,
      teachingHoursPerWeek: hoursPerWeek,
      uploadedBy: actor.uid,
      status: 'analyzed',
    });

    const chapterIdByNumber = new Map<number, string>();
    const topicIdByKey = new Map<string, string>();

    for (const [idx, ch] of analysis.chapters.entries()) {
      const chId = await saveChapter({
        syllabusId: sylId,
        classId: targetClassId,
        subjectId: targetSubjectId,
        chapterNumber: ch.chapterNumber,
        chapterName: ch.chapterName,
        description: ch.description,
        learningObjectives: ch.learningObjectives,
        expectedOutcomes: ch.expectedOutcomes,
        prerequisites: ch.prerequisites,
        difficulty: ch.difficulty,
        estimatedDays: ch.estimatedDays,
        orderIndex: idx + 1,
        isActive: true,
      });
      chapterIdByNumber.set(ch.chapterNumber, chId);

      for (const [tIdx, top] of ch.topics.entries()) {
        const topId = await saveTopic({
          chapterId: chId,
          syllabusId: sylId,
          classId: targetClassId,
          subjectId: targetSubjectId,
          topicName: top.topicName,
          subtopics: top.subtopics.slice(0, 20),
          orderIndex: tIdx + 1,
          isActive: true,
        });
        topicIdByKey.set(`${ch.chapterNumber}:${top.topicName}`, topId);
      }
    }

    let firstLessonId: string | undefined;
    let firstLessonMeta: SyllabusAnalysisResult['dayWisePlan'][number] | undefined;
    let firstChapterId: string | undefined;

    for (const [idx, day] of analysis.dayWisePlan.entries()) {
      const chId =
        chapterIdByNumber.get(day.chapterNumber) ||
        Array.from(chapterIdByNumber.values())[0];
      if (!chId) continue;
      const topId = topicIdByKey.get(`${day.chapterNumber}:${day.topicName}`);
      const lessonId = await saveLesson({
        syllabusId: sylId,
        classId: targetClassId,
        subjectId: targetSubjectId,
        chapterId: chId,
        chapterName: day.chapterName,
        chapterNumber: day.chapterNumber,
        topicId: topId,
        topicName: day.topicName,
        subtopic: day.subtopic,
        dayNumber: day.dayNumber,
        scheduledDate: day.scheduledDate ? day.scheduledDate.slice(0, 80) : '',
        title: day.topicName,
        learningObjective: day.learningObjective,
        status: 'draft',
        pptStatus: 'pending',
        videoStatus: 'pending',
        assignmentStatus: 'pending',
        versionNumber: 1,
        updatedBy: actor.uid,
        updatedByName: actor.name,
      });
      if (idx === 0) {
        firstLessonId = lessonId;
        firstLessonMeta = day;
        firstChapterId = chId;
      }
    }

    await logAuditEvent({
      actorId: actor.uid,
      actorName: actor.name,
      action: 'syllabus_imported',
      targetType: 'syllabus',
      targetId: sylId,
      summary: `Imported ${fileName} (${analysis.dayWisePlan.length} sessions · ${classDays.join(' & ')})`,
    });

    // Automatically prepare Day 1's Theory + Practical + Quiz + Assignment so redirect lands on ready content
    if (prepareFirstDay && firstLessonId && firstLessonMeta && firstChapterId) {
      try {
        setAnalyzeStatus('Preparing Day 1 Theory, Practical & Quiz...');
        const { lesson: generated } = await apiGenerateLesson({
          className: activeClassName,
          subjectName: activeSubjectName,
          syllabusContext: analysis.extractedSummary || '',
          chapterName: firstLessonMeta.chapterName,
          dayNumber: firstLessonMeta.dayNumber,
          topicName: firstLessonMeta.topicName,
          subtopic: firstLessonMeta.subtopic || firstLessonMeta.topicName,
          learningObjective: firstLessonMeta.learningObjective,
        });

        setAnalyzeStatus('Preparing Day 1 Video Script & Assignment...');
        const [assignPacket, videoPacket] = await Promise.all([
          apiGenerateAssignment({
            className: activeClassName,
            subjectName: activeSubjectName,
            lesson: generated as Record<string, unknown>,
          }),
          apiGenerateVideo({
            className: activeClassName,
            subjectName: activeSubjectName,
            lesson: generated as Record<string, unknown>,
          }),
        ]);
        const assignRes = assignPacket.result;
        const vidRes = videoPacket.video;

        await Promise.all([
          saveAssignment({
            lessonId: firstLessonId,
            classId: targetClassId,
            status: 'ready',
            difficulty: assignRes.difficulty,
            remember: assignRes.remember,
            understand: assignRes.understand,
            apply: assignRes.apply,
            think: assignRes.think,
            creativeActivity: assignRes.creativeActivity,
          }),
          saveAnswerKey({
            lessonId: firstLessonId,
            answers: assignRes.answers,
            gradingNotes: assignRes.gradingNotes,
          }),
          saveVideoContent({
            lessonId: firstLessonId,
            classId: targetClassId,
            durationMinutes: vidRes.durationMinutes,
            voiceoverTone: vidRes.voiceoverTone,
            status: 'ready',
            scenes: vidRes.scenes,
          }),
          saveLesson(
            {
              ...generated,
              classId: targetClassId,
              subjectId: targetSubjectId,
              chapterId: firstChapterId,
              chapterName: firstLessonMeta.chapterName,
              chapterNumber: firstLessonMeta.chapterNumber,
              topicName: firstLessonMeta.topicName,
              subtopic: firstLessonMeta.subtopic,
              scheduledDate: firstLessonMeta.scheduledDate ? firstLessonMeta.scheduledDate.slice(0, 80) : '',
              dayNumber: firstLessonMeta.dayNumber,
              title: String(generated.title || firstLessonMeta.topicName),
              status: 'ready',
              assignmentStatus: 'ready',
              videoStatus: 'ready',
              versionNumber: 2,
              updatedBy: actor.uid,
              updatedByName: actor.name,
            },
            firstLessonId,
            { label: 'Auto-Prepared Day 1 Bundle', authorId: actor.uid, authorName: actor.name }
          ),
        ]);
      } catch (prepErr) {
        // Non-blocking: syllabus and all day-wise sessions are already safely saved in Firestore!
        console.warn('Day 1 auto-prep skipped:', prepErr);
      }
    }

    return {
      syllabusId: sylId,
      classId: targetClassId,
      subjectId: targetSubjectId,
      firstLessonId,
    };
  };

  const handleAnalyze = async () => {
    if (!file) {
      setErrorMsg('Please choose a syllabus file first.');
      return;
    }
    if (!activeClassName || !activeSubjectName) {
      setErrorMsg('Please enter or select a Class and Subject.');
      return;
    }
    setAnalyzing(true);
    setAnalyzeStatus('Preparing syllabus file...');
    setErrorMsg(null);
    setNotice(null);
    try {
      const base64Data = await fileToBase64(file);
      const res = await apiAnalyzeSyllabus(
        {
          fileName: file.name,
          base64Data,
          className: activeClassName,
          subjectName: activeSubjectName,
          academicYear,
          teachingHoursPerWeek: hoursPerWeek,
          targetDays: targetDays ? Number(targetDays) : undefined,
          classDays,
          startTime,
          endTime,
          startDate,
        },
        (msg) => setAnalyzeStatus(msg)
      );

      setExtractedMeta(res);
      setAnalyzeStatus('Saving syllabus & scheduled days to database...');
      const committed = await persistAnalysisToDatabase(res, file.name, true);
      setExtractedMeta(null);
      setFile(null);
      setNotice(
        `Saved ${res.analysis.chapters.length} chapters and ${res.analysis.dayWisePlan.length} scheduled days! Opening Day 1...`
      );
      onCommitted(committed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Syllabus analysis failed.');
    } finally {
      setAnalyzing(false);
      setAnalyzeStatus('');
    }
  };

  const handleCommitPlan = async () => {
    if (!extractedMeta || !file) return;
    setCommitting(true);
    setErrorMsg(null);
    try {
      const committed = await persistAnalysisToDatabase(extractedMeta, file.name, true);
      setExtractedMeta(null);
      setFile(null);
      setNotice(`Saved ${extractedMeta.analysis.chapters.length} chapters and ${extractedMeta.analysis.dayWisePlan.length} scheduled lessons!`);
      onCommitted(committed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save analyzed curriculum.');
    } finally {
      setCommitting(false);
    }
  };

  const updateDayField = (
    index: number,
    field: 'topicName' | 'scheduledDate',
    value: string
  ) => {
    if (!extractedMeta) return;
    setExtractedMeta((prev) => {
      if (!prev) return prev;
      const plan = [...prev.analysis.dayWisePlan];
      plan[index] = { ...plan[index], [field]: value };
      return { ...prev, analysis: { ...prev.analysis, dayWisePlan: plan } };
    });
  };

  const totalWeeks = extractedMeta
    ? Math.ceil(extractedMeta.analysis.dayWisePlan.length / Math.max(classDays.length, 1))
    : 0;

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold text-[#0B1B4A]">
              Upload Official Syllabus
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Supports PDF, DOCX, DOC, XLSX, CSV, PPTX, and TXT. Sessions are automatically mapped onto your weekly class schedule.
            </p>
          </div>
          {classes.length === 0 && (
            <button
              type="button"
              onClick={() => void handleQuickSeed()}
              disabled={seeding}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#00A8E8] text-[#06102E] rounded-lg hover:bg-sky-300 cursor-pointer disabled:opacity-60"
            >
              {seeding ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Database className="w-3.5 h-3.5" />}
              {seeding ? 'Loading...' : 'Load Starter Classes 4–9'}
            </button>
          )}
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Class</label>
            {classes.length > 0 ? (
              <select
                value={effectiveClassId}
                onChange={(e) => setClassId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-[#F8FAFC]"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>{c.className}</option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={customClassName}
                onChange={(e) => setCustomClassName(e.target.value)}
                placeholder="e.g., Class 4"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-[#F8FAFC]"
              />
            )}
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Subject</label>
            {filteredSubjects.length > 0 ? (
              <select
                value={effectiveSubjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-[#F8FAFC]"
              >
                {filteredSubjects.map((s) => (
                  <option key={s.id} value={s.id}>{s.subjectName}</option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={customSubjectName}
                onChange={(e) => setCustomSubjectName(e.target.value)}
                placeholder="e.g., Artificial Intelligence"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-[#F8FAFC]"
              />
            )}
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Academic Year</label>
            <input
              type="text"
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-[#F8FAFC]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Total Sessions (optional)</label>
            <input
              type="number"
              min={1}
              max={200}
              value={targetDays}
              onChange={(e) => setTargetDays(e.target.value)}
              placeholder="Auto-calculated"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-[#F8FAFC] tabular-nums"
            />
          </div>
        </div>

        {/* Weekly Class Schedule (Default: Saturday & Sunday, 4:00 PM – 6:00 PM) */}
        <div className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#0B1B4A]">
              <CalendarClock className="w-4 h-4 text-[#0284C7]" />
              Weekly Class Schedule
            </div>
            <div className="text-xs text-slate-600 font-mono tabular-nums">
              {classDays.length} classes/week · {sessionHours} hrs/class · {hoursPerWeek} hrs/week
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {WEEKDAYS.map((day) => {
              const active = classDays.includes(day);
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => toggleDay(day)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#0B1B4A] border-[#0B1B4A] text-white'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {day.slice(0, 3)}
                </button>
              );
            })}
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Start Date</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Start Time</label>
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">End Time</label>
              <input
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
          </div>
        </div>

        <label className="block border-2 border-dashed border-slate-300 rounded-xl p-8 text-center hover:border-[#0284C7] transition-colors cursor-pointer bg-[#F8FAFC]">
          <input
            type="file"
            accept=".pdf,.docx,.doc,.xlsx,.xls,.csv,.pptx,.txt"
            onChange={(e) => {
              setFile(e.target.files?.[0] || null);
              setErrorMsg(null);
            }}
            className="sr-only"
          />
          <FileUp className="w-7 h-7 text-[#0284C7] mx-auto mb-2" />
          <div className="text-sm font-medium text-[#0B1B4A]">
            {file ? file.name : 'Choose syllabus file (PDF, DOCX, DOC, XLSX, CSV, PPTX, TXT)'}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {file ? `${(file.size / 1024).toFixed(1)} KB ready for AI analysis` : 'Maximum 15 MB per upload'}
          </div>
        </label>

        {errorMsg && (
          <div className="bg-red-50 border border-red-200 text-red-800 text-sm px-4 py-3 rounded-lg">
            {errorMsg}
          </div>
        )}
        {notice && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm px-4 py-3 rounded-lg">
            {notice}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-500">
            Target: <strong className="text-[#0B1B4A]">{activeClassName}</strong> · <strong className="text-[#0B1B4A]">{activeSubjectName}</strong>
          </div>
          <button
            onClick={() => void handleAnalyze()}
            disabled={analyzing || !file}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0B1B4A] text-white text-sm font-semibold rounded-lg hover:bg-[#132866] cursor-pointer disabled:opacity-50"
          >
            {analyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileUp className="w-4 h-4" />}
            {analyzing ? (analyzeStatus || 'Analyzing Syllabus...') : 'Analyze Syllabus & Plan Days'}
          </button>
        </div>
      </div>

      {/* Preview Extracted Plan Before Committing */}
      {extractedMeta && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <div className="text-xs text-emerald-700 font-medium flex items-center gap-1.5 mb-1">
                <CheckCircle2 className="w-4 h-4" />
                {extractedMeta.analysis.chapters.length} Chapters · {extractedMeta.analysis.dayWisePlan.length} Classes · ~{totalWeeks} Weeks ({classDays.join(' & ')})
              </div>
              <h3 className="font-display text-lg font-bold text-[#0B1B4A]">
                Review & Adjust Scheduled Day-Wise Plan
              </h3>
              <p className="text-xs text-slate-600 mt-1 max-w-2xl">
                {extractedMeta.analysis.extractedSummary}
              </p>
            </div>
            <button
              onClick={() => void handleCommitPlan()}
              disabled={committing}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0B1B4A] text-white text-sm font-semibold rounded-lg hover:bg-[#132866] cursor-pointer disabled:opacity-50"
            >
              {committing ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              {committing ? 'Saving Plan...' : 'Save Chapters & Create Scheduled Days'}
            </button>
          </div>

          <div className="space-y-2 max-h-[28rem] overflow-y-auto pr-1">
            {extractedMeta.analysis.dayWisePlan.map((d, idx) => (
              <div
                key={`${d.dayNumber}-${idx}`}
                className="grid sm:grid-cols-12 gap-2.5 items-center p-3 bg-[#F8FAFC] border border-slate-200 rounded-lg text-sm"
              >
                <div className="sm:col-span-1 font-mono text-xs font-semibold text-[#0284C7] tabular-nums">
                  Day {d.dayNumber}
                </div>
                <input
                  type="text"
                  value={d.scheduledDate || ''}
                  onChange={(e) => updateDayField(idx, 'scheduledDate', e.target.value)}
                  className="sm:col-span-4 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md font-mono text-slate-700 tabular-nums"
                />
                <input
                  type="text"
                  value={d.topicName}
                  onChange={(e) => updateDayField(idx, 'topicName', e.target.value)}
                  className="sm:col-span-5 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md font-medium text-[#0B1B4A]"
                />
                <div className="sm:col-span-2 text-xs text-slate-500 capitalize text-right">
                  {d.lessonType} · {d.durationHours || sessionHours}h
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
