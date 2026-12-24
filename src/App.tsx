import {
  BookOpen,
  CalendarDays,
  ClipboardCheck,
  Download,
  FileUp,
  GraduationCap,
  Layers,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  Search,
  Shield,
  TrendingUp,
  UserCircle2,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { AdminPortal, type AdminNavKey } from './components/AdminPortal.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { LandingPage } from './components/LandingPage.tsx';
import { StudentPortal, type StudentNavKey } from './components/StudentPortal.tsx';
import { AuthProvider, useAuth } from './contexts/AuthContext.tsx';
import {
  fetchAllStudentProgress,
  fetchAllUsers,
  fetchAuditLogs,
  fetchChapters,
  fetchClasses,
  fetchLessons,
  fetchStudentProgress,
  fetchSubjects,
  fetchSyllabi,
  fetchTopics,
} from './lib/curriculumService.ts';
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
} from './types/curriculum.ts';

function WorkspaceApp() {
  const { firebaseUser, profile, authReady, authError, isAdmin, isStaff, signInWithGoogle, logout, refreshProfile } = useAuth();
  const [mode, setMode] = useState<'student' | 'admin'>('student');
  const [studentNav, setStudentNav] = useState<StudentNavKey>('dashboard');
  const [adminNav, setAdminNav] = useState<AdminNavKey>('overview');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [classes, setClasses] = useState<ClassLevel[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [syllabi, setSyllabi] = useState<Syllabus[]>([]);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [myProgress, setMyProgress] = useState<StudentProgress[]>([]);
  const [allProgress, setAllProgress] = useState<StudentProgress[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [loadingData, setLoadingData] = useState(false);

  const navKey = firebaseUser ? `skillx_nav_${firebaseUser.uid}` : null;
  const [navRestoredKey, setNavRestoredKey] = useState<string | null>(null);

  // Restore saved navigation state on sign-in / refresh
  useEffect(() => {
    if (!firebaseUser || !navKey) return;
    try {
      const raw = localStorage.getItem(navKey);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<{
          mode: 'student' | 'admin';
          adminNav: AdminNavKey;
          studentNav: StudentNavKey;
        }>;
        if (saved.adminNav) setAdminNav(saved.adminNav);
        if (saved.studentNav) setStudentNav(saved.studentNav);
        if (saved.mode === 'admin' && isStaff) {
          setMode('admin');
          setNavRestoredKey(navKey);
          return;
        }
        if (saved.mode === 'student') {
          setMode('student');
          setNavRestoredKey(navKey);
          return;
        }
      }
    } catch {
      // fall through to default
    }
    setMode(isStaff ? 'admin' : 'student');
    setNavRestoredKey(navKey);
  }, [firebaseUser, navKey, isStaff]);

  useEffect(() => {
    if (!navKey || navRestoredKey !== navKey) return;
    try {
      localStorage.setItem(navKey, JSON.stringify({ mode, adminNav, studentNav }));
    } catch {
      // ignore storage errors
    }
  }, [navKey, navRestoredKey, mode, adminNav, studentNav]);

  const loadWorkspaceData = useCallback(async () => {
    if (!firebaseUser) return;
    setLoadingData(true);
    try {
      const [cls, sub, chap, les, mine] = await Promise.all([
        fetchClasses(isStaff).catch(() => []),
        fetchSubjects(isStaff).catch(() => []),
        fetchChapters(isStaff).catch(() => []),
        fetchLessons(isStaff).catch(() => []),
        fetchStudentProgress(firebaseUser.uid).catch(() => []),
      ]);
      setClasses(cls);
      setSubjects(sub);
      setChapters(chap);
      setLessons(les);
      setMyProgress(mine);

      if (isStaff) {
        const [syl, top, usr, allProg, logs] = await Promise.all([
          fetchSyllabi().catch(() => []),
          fetchTopics(true).catch(() => []),
          fetchAllUsers().catch(() => []),
          fetchAllStudentProgress().catch(() => []),
          isAdmin ? fetchAuditLogs().catch(() => []) : Promise.resolve([]),
        ]);
        setSyllabi(syl);
        setTopics(top);
        setUsers(usr);
        setAllProgress(allProg);
        setAuditLogs(logs);
      }
    } finally {
      setLoadingData(false);
    }
  }, [firebaseUser, isStaff, isAdmin]);

  useEffect(() => {
    if (authReady && firebaseUser) {
      void loadWorkspaceData();
    }
  }, [authReady, firebaseUser, loadWorkspaceData]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center">
        <Loader2 className="w-6 h-6 text-[#0B1B4A] animate-spin" />
      </div>
    );
  }

  if (!firebaseUser || !profile) {
    return <LandingPage onSignIn={() => void signInWithGoogle()} authError={authError} />;
  }

  const studentMenu: Array<{ key: StudentNavKey; label: string; icon: typeof LayoutDashboard }> = [
    { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { key: 'curriculum', label: 'Curriculum', icon: Layers },
    { key: 'assignments', label: 'Assignments', icon: ClipboardCheck },
    { key: 'progress', label: 'Progress', icon: TrendingUp },
    { key: 'downloads', label: 'Downloads', icon: Download },
    { key: 'profile', label: 'Profile', icon: UserCircle2 },
  ];

  const adminMenu: Array<{ key: AdminNavKey; label: string; icon: typeof LayoutDashboard }> = [
    { key: 'overview', label: 'Dashboard', icon: LayoutDashboard },
    { key: 'daily_content', label: 'Day-Wise Content', icon: CalendarDays },
    { key: 'syllabus', label: 'Syllabus Upload', icon: FileUp },
    { key: 'classes_subjects', label: 'Classes & Subjects', icon: GraduationCap },
    { key: 'users_reports', label: 'Users & Reports', icon: Users },
    ...(isAdmin ? [{ key: 'audit_logs' as AdminNavKey, label: 'Audit Logs', icon: Shield }] : []),
  ];

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full">
      <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between">
        <img
          src="/assets/aistudio/skillx_junior_aa8762b5.png"
          alt="NATTON SkillX Junior"
          referrerPolicy="no-referrer"
          className="h-8 w-auto object-contain"
        />
        <button
          onClick={() => setDrawerOpen(false)}
          className="lg:hidden p-1.5 text-slate-500 hover:text-[#0B1B4A]"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {isStaff && (
        <div className="px-4 pt-4">
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              onClick={() => setMode('admin')}
              className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                mode === 'admin' ? 'bg-white text-[#0B1B4A] shadow-sm' : 'text-slate-600'
              }`}
            >
              {isAdmin ? 'Admin' : 'Teacher'}
            </button>
            <button
              onClick={() => setMode('student')}
              className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                mode === 'student' ? 'bg-white text-[#0B1B4A] shadow-sm' : 'text-slate-600'
              }`}
            >
              Student View
            </button>
          </div>
        </div>
      )}

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {mode === 'student'
          ? studentMenu.map((item) => (
              <button
                key={item.key}
                onClick={() => {
                  setStudentNav(item.key);
                  setSearchQuery('');
                  setDrawerOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                  studentNav === item.key
                    ? 'bg-[#0B1B4A] text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-[#0B1B4A]'
                }`}
              >
                <item.icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            ))
          : adminMenu.map((item) => (
              <button
                key={item.key}
                onClick={() => {
                  setAdminNav(item.key);
                  setDrawerOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                  adminNav === item.key
                    ? 'bg-[#0B1B4A] text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-[#0B1B4A]'
                }`}
              >
                <item.icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            ))}
      </nav>

      <div className="p-4 border-t border-slate-200 space-y-3">
        <div className="px-2">
          <div className="text-sm font-semibold text-[#0B1B4A] truncate">{profile.name}</div>
          <div className="text-xs text-slate-500 capitalize truncate">
            {profile.role.replace('_', ' ')}
          </div>
        </div>
        <button
          onClick={() => void logout()}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 bg-white border-r border-slate-200 fixed inset-y-0 left-0 z-20">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="w-64 bg-white border-r border-slate-200 h-full shadow-xl">
            {renderSidebarContent()}
          </div>
          <button
            className="flex-1 bg-slate-900/40"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close overlay"
          />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="sticky top-0 z-10 h-16 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-[#0B1B4A] cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm font-semibold text-[#0B1B4A] truncate">
              {mode === 'admin'
                ? adminMenu.find((m) => m.key === adminNav)?.label
                : studentMenu.find((m) => m.key === studentNav)?.label}
            </div>
          </div>

          {mode === 'student' && (
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search class, chapter, or topic..."
                className="w-full pl-9 pr-3 py-1.5 text-sm bg-[#F8FAFC] border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0284C7]/30"
              />
            </div>
          )}

          <div className="flex items-center gap-2 shrink-0 text-xs text-slate-500">
            <BookOpen className="w-4 h-4 text-[#0284C7] hidden sm:block" />
            <span className="hidden sm:inline">{profile.name}</span>
          </div>
        </header>

        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
          {loadingData && classes.length === 0 ? (
            <div className="py-20 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-[#0B1B4A]" />
              Loading your curriculum...
            </div>
          ) : mode === 'admin' && isStaff ? (
            <AdminPortal
              activeNav={adminNav}
              onChangeNav={setAdminNav}
              actor={profile}
              isAdmin={isAdmin}
              classes={classes}
              subjects={subjects}
              syllabi={syllabi}
              chapters={chapters}
              topics={topics}
              lessons={lessons}
              users={users}
              allProgress={allProgress}
              auditLogs={auditLogs}
              onRefreshAll={loadWorkspaceData}
            />
          ) : (
            <StudentPortal
              activeNav={studentNav}
              onChangeNav={setStudentNav}
              profile={profile}
              classes={classes}
              subjects={subjects}
              chapters={chapters}
              lessons={lessons}
              progressList={myProgress}
              searchQuery={searchQuery}
              isStaff={isStaff}
              onRefreshProgress={() => void loadWorkspaceData()}
              onProfileUpdated={(patch) => refreshProfile(patch)}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <WorkspaceApp />
      </AuthProvider>
    </ErrorBoundary>
  );
}
