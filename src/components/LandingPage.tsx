import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Cloud,
  Eye,
  EyeOff,
  FileUp,
  Loader2,
  Lock,
  Mail,
  Presentation,
  Video,
  X,
} from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { SAMPLE_PUBLIC_CLASSES, SHOWCASE_LESSON_SAMPLE } from '../lib/seedData.ts';

interface LandingPageProps {
  onSignInGoogle: () => Promise<void> | void;
  onSignInEmail: (email: string, password: string) => Promise<void>;
  onSignUpEmail: (email: string, password: string, name: string) => Promise<void>;
  onResetPassword: (email: string) => Promise<void>;
  onClearAuthError?: () => void;
  authError: string | null;
}

const LESSON_FLOW_STEPS = [
  {
    num: '01',
    title: 'Real-World Hook',
    description: 'Opens with a relatable moment students already see at home or school before any textbook term appears.',
    accent: 'bg-[#0284C7]',
  },
  {
    num: '02',
    title: 'Story & Curiosity',
    description: 'Follows a short age-matched story and asks a thinking question that sparks genuine wonder.',
    accent: 'bg-[#F15A29]',
  },
  {
    num: '03',
    title: 'Concept & Definition',
    description: 'Connects the mystery to the official concept, a crisp textbook-ready definition, and a simpler analogy.',
    accent: 'bg-[#65A30D]',
  },
  {
    num: '04',
    title: 'Examples & Applications',
    description: 'Pairs everyday examples, key terms, and common misconception checks tailored to Classes 4–9.',
    accent: 'bg-[#D97706]',
  },
  {
    num: '05',
    title: 'PPT, Script & Assignment',
    description: 'Generates aligned 14-slide decks, future video scripts, and daily Bloom-tiered assignments with hidden answer keys.',
    accent: 'bg-[#0B1B4A]',
  },
];

export function LandingPage({
  onSignInGoogle,
  onSignInEmail,
  onSignUpEmail,
  onResetPassword,
  onClearAuthError,
  authError,
}: LandingPageProps) {
  const [previewGrade, setPreviewGrade] = useState<'class4' | 'class9'>('class4');
  const [loginOpen, setLoginOpen] = useState(false);
  const [authTab, setAuthTab] = useState<'signin' | 'signup'>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localNotice, setLocalNotice] = useState<string | null>(null);

  const openLoginModal = () => {
    setLocalError(null);
    setLocalNotice(null);
    onClearAuthError?.();
    setLoginOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setLocalNotice(null);
    setSubmitting(true);
    try {
      if (authTab === 'signin') {
        await onSignInEmail(email, password);
      } else {
        await onSignUpEmail(email, password, fullName);
        setLocalNotice('Account created! Check your inbox for a verification email.');
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPassword = async () => {
    setLocalError(null);
    setLocalNotice(null);
    setSubmitting(true);
    try {
      await onResetPassword(email);
      setLocalNotice('Password reset link sent. Please check your email inbox.');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to send reset link.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F8FC] text-[#0B1B4A]">
      {/* Strictly 3-zone Top Bar Contract with logo-color top accent */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200/80">
        <div className="h-1 w-full flex">
          <div className="flex-1 bg-[#0B1B4A]" />
          <div className="flex-1 bg-[#00A8E8]" />
          <div className="flex-1 bg-[#F15A29]" />
          <div className="flex-1 bg-[#7CB518]" />
          <div className="flex-1 bg-[#FBB03B]" />
        </div>
        <div className="max-w-6xl mx-auto px-6 h-24 sm:h-28 flex items-center justify-between gap-8">
          <a href="#top" className="flex items-center shrink-0">
            <img
              src="/assets/aistudio/skillx_junior_aa8762b5.png"
              alt="NATTON SkillX Junior"
              referrerPolicy="no-referrer"
              className="h-[72px] sm:h-20 md:h-24 w-auto object-contain"
            />
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#lesson-flow" className="hover:text-[#0B1B4A] transition-colors whitespace-nowrap shrink-0">
              Lesson Flow
            </a>
            <a href="#classes" className="hover:text-[#0B1B4A] transition-colors whitespace-nowrap shrink-0">
              Classes 4–9
            </a>
            <a href="#deliverables" className="hover:text-[#0B1B4A] transition-colors whitespace-nowrap shrink-0">
              Deliverables
            </a>
            <a href="#workflow" className="hover:text-[#0B1B4A] transition-colors whitespace-nowrap shrink-0">
              For Teachers
            </a>
          </nav>

          <button
            onClick={openLoginModal}
            className="px-5 py-2.5 bg-[#0B1B4A] text-white text-sm font-semibold rounded-lg hover:bg-[#132866] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Start Learning
          </button>
        </div>
      </header>

      <main id="top">
        {authError && (
          <div className="max-w-6xl mx-auto px-6 pt-4">
            <div className="bg-red-50 border border-red-200 text-red-800 text-sm px-4 py-3 rounded-lg">
              {authError}
            </div>
          </div>
        )}

        {/* Hero Section */}
        <section className="max-w-6xl mx-auto px-6 pt-14 pb-16 lg:pt-20 lg:pb-20">
          <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs font-medium text-[#0284C7] tracking-wide mb-4">
                Classes 4–9 · Story-First AI Curriculum
              </p>
              <h1
                className="font-display font-bold text-[#0B1B4A] tracking-tight leading-[1.08] mb-5"
                style={{ fontSize: 'clamp(2.5rem, 4.5vw, 3.75rem)', textWrap: 'balance' }}
              >
                Learn AI Step by Step.
              </h1>
              <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl mb-8">
                From real-world stories to concepts, examples, activities and assignments — learn every day with a structured AI-powered curriculum built strictly from your uploaded syllabus.
              </p>

              <div className="flex flex-wrap items-center gap-4">
                <button
                  onClick={openLoginModal}
                  className="inline-flex items-center gap-2 px-6 py-3 bg-[#0B1B4A] text-white text-sm font-semibold rounded-lg hover:bg-[#132866] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Start Learning
                  <ArrowRight className="w-4 h-4" />
                </button>
                <a
                  href="#lesson-flow"
                  className="inline-flex items-center px-5 py-3 bg-white border border-slate-300 text-[#0B1B4A] text-sm font-medium rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  Explore Curriculum
                </a>
              </div>

              <p className="text-xs text-slate-500 mt-6">
                Sign in with your username (email) &amp; password or Google to sync lessons across every device.
              </p>
            </div>

            {/* Interactive Age-Adapted Lesson Preview Card */}
            <div className="lg:col-span-6 flex">
              <div className="w-full bg-white border border-slate-200 rounded-2xl p-6 sm:p-7 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
                    <span className="text-xs text-slate-500 font-medium">
                      Live Pedagogy Comparison
                    </span>
                    <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                      <button
                        onClick={() => setPreviewGrade('class4')}
                        className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          previewGrade === 'class4'
                            ? 'bg-white text-[#0B1B4A] shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Class 4
                      </button>
                      <button
                        onClick={() => setPreviewGrade('class9')}
                        className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          previewGrade === 'class9'
                            ? 'bg-white text-[#0B1B4A] shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Class 9
                      </button>
                    </div>
                  </div>

                  {previewGrade === 'class4' ? (
                    <div className="pt-5 space-y-4">
                      <div className="text-xs text-slate-500">
                        {SHOWCASE_LESSON_SAMPLE.classLabel} · {SHOWCASE_LESSON_SAMPLE.subjectLabel} · Day {SHOWCASE_LESSON_SAMPLE.dayNumber}
                      </div>
                      <h2 className="font-display text-2xl font-bold text-[#0B1B4A]">
                        {SHOWCASE_LESSON_SAMPLE.title}
                      </h2>
                      <div className="space-y-3 text-sm leading-relaxed text-slate-700">
                        <div>
                          <div className="text-xs font-semibold text-[#F15A29] mb-1">Step 1 · Real-World Story</div>
                          <p>{SHOWCASE_LESSON_SAMPLE.story}</p>
                        </div>
                        <div className="pt-2 border-t border-slate-100">
                          <div className="text-xs font-semibold text-[#0284C7] mb-1">Step 2 · Thinking Question</div>
                          <p className="font-medium text-[#0B1B4A]">{SHOWCASE_LESSON_SAMPLE.thinkingQuestion}</p>
                        </div>
                        <div className="pt-2 border-t border-slate-100">
                          <div className="text-xs font-semibold text-[#65A30D] mb-1">Step 3 · Simple Definition</div>
                          <p>{SHOWCASE_LESSON_SAMPLE.definition}</p>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="pt-5 space-y-4">
                      <div className="text-xs text-slate-500">
                        Class 9 · Artificial Intelligence · Day 1
                      </div>
                      <h2 className="font-display text-2xl font-bold text-[#0B1B4A]">
                        Rule-Based Systems vs Machine Learning
                      </h2>
                      <div className="space-y-3 text-sm leading-relaxed text-slate-700">
                        <div>
                          <div className="text-xs font-semibold text-[#F15A29] mb-1">Step 1 · Industry Case</div>
                          <p>
                            A regional hospital wrote strict brightness rules to flag blurry X-rays, but newer scanners broke the threshold. Switching to a model trained on 15,000 labeled scans cut false flags immediately.
                          </p>
                        </div>
                        <div className="pt-2 border-t border-slate-100">
                          <div className="text-xs font-semibold text-[#0284C7] mb-1">Step 2 · Analytical Question</div>
                          <p className="font-medium text-[#0B1B4A]">
                            Why do hand-crafted if-else rules fail on noisy real-world inputs like speech, X-rays, or traffic?
                          </p>
                        </div>
                        <div className="pt-2 border-t border-slate-100">
                          <div className="text-xs font-semibold text-[#65A30D] mb-1">Step 3 · Formal Definition</div>
                          <p>
                            Machine Learning infers statistical decision boundaries directly from data during training so models can generalize to unseen inputs at inference time.
                          </p>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <div className="pt-5 mt-5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                  <span>Same topic, calibrated depth</span>
                  <span className="font-mono tabular-nums text-[#0B1B4A]">14 Slides · 8-Task Assignment</span>
                </div>
              </div>
            </div>
          </div>

          {/* Full-width 4-column summary strip below hero */}
          <div className="mt-14 pt-8 border-t border-slate-200 grid grid-cols-2 lg:grid-cols-4 gap-8">
            <div>
              <div className="font-display text-2xl font-bold text-[#0B1B4A] tabular-nums">Classes 4–9</div>
              <div className="text-sm text-slate-600 mt-1">Six distinct age-calibrated reading levels</div>
            </div>
            <div>
              <div className="font-display text-2xl font-bold text-[#0B1B4A] tabular-nums">7 File Formats</div>
              <div className="text-sm text-slate-600 mt-1">Upload PDF, DOCX, DOC, XLSX, CSV, PPTX, TXT</div>
            </div>
            <div>
              <div className="font-display text-2xl font-bold text-[#0B1B4A] tabular-nums">14 Slides / Day</div>
              <div className="text-sm text-slate-600 mt-1">Auto-aligned PPTX, theory PDF, and video script</div>
            </div>
            <div>
              <div className="font-display text-2xl font-bold text-[#0B1B4A] tabular-nums">Cloud Synced</div>
              <div className="text-sm text-slate-600 mt-1">Resume lessons seamlessly from any device</div>
            </div>
          </div>
        </section>

        {/* Story-First Lesson Flow */}
        <section id="lesson-flow" className="bg-white border-y border-slate-200 py-20">
          <div className="max-w-6xl mx-auto px-6">
            <div className="max-w-2xl mb-12">
              <p className="text-xs font-medium text-[#0284C7] mb-2">Pedagogical Sequence</p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#0B1B4A] tracking-tight mb-3">
                Never begin with a textbook definition.
              </h2>
              <p className="text-slate-600 leading-relaxed">
                Every generated day follows the exact classroom teaching rhythm designed to turn curiosity into lasting understanding.
              </p>
            </div>

            <div className="grid md:grid-cols-5 gap-6">
              {LESSON_FLOW_STEPS.map((step) => (
                <div key={step.num} className="pt-5 border-t border-slate-200 flex flex-col">
                  <div className={`w-8 h-1 ${step.accent} mb-4`} />
                  <div className="font-mono text-xs text-slate-500 tabular-nums mb-1">{step.num}</div>
                  <h3 className="font-display text-base font-bold text-[#0B1B4A] mb-2">{step.title}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{step.description}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Classes 4-9 Progression */}
        <section id="classes" className="max-w-6xl mx-auto px-6 py-20">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-12">
            <div>
              <p className="text-xs font-medium text-[#F15A29] mb-2">Adaptive Difficulty</p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#0B1B4A] tracking-tight">
                Six grades, matched to how learners grow.
              </h2>
            </div>
            <p className="text-sm text-slate-600 max-w-sm">
              Vocabulary, stories, analogies, and assignment rigor adjust automatically for each class.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {SAMPLE_PUBLIC_CLASSES.map((cls, idx) => {
              const barColors = [
                'bg-[#F15A29]',
                'bg-[#65A30D]',
                'bg-[#D97706]',
                'bg-[#0284C7]',
                'bg-[#0B1B4A]',
                'bg-[#00A8E8]',
              ];
              return (
                <div
                  key={cls.id}
                  className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between"
                >
                  <div>
                    <div className={`w-10 h-1 ${barColors[idx % barColors.length]} mb-5`} />
                    <div className="text-xs text-slate-500 mb-1">
                      {cls.ageRange} · {cls.difficultyTier}
                    </div>
                    <h3 className="font-display text-xl font-bold text-[#0B1B4A] mb-2">
                      {cls.className}
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed">{cls.description}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Deliverables */}
        <section id="deliverables" className="bg-white border-y border-slate-200 py-20">
          <div className="max-w-6xl mx-auto px-6">
            <div className="max-w-2xl mb-12">
              <p className="text-xs font-medium text-[#65A30D] mb-2">Every Single Day</p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#0B1B4A] tracking-tight mb-3">
                One syllabus upload. Four synchronized formats.
              </h2>
              <p className="text-slate-600">
                Theory, slides, video script, and assignments share the same story, terms, and examples so students never hear mixed messages.
              </p>
            </div>

            <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-8">
              <div>
                <BookOpen className="w-5 h-5 text-[#0B1B4A] mb-3" />
                <h3 className="font-display text-lg font-bold text-[#0B1B4A] mb-1.5">Interactive Theory</h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Complete 13-step daily lesson with "Let's make it simpler" analogies, myths vs truths, key terms, and PDF export.
                </p>
              </div>
              <div>
                <Presentation className="w-5 h-5 text-[#0284C7] mb-3" />
                <h3 className="font-display text-lg font-bold text-[#0B1B4A] mb-1.5">14-Slide PPTX Deck</h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Visually simplified classroom slides with speaker notes and visual cues, downloadable as a real PowerPoint file.
                </p>
              </div>
              <div>
                <Video className="w-5 h-5 text-[#F15A29] mb-3" />
                <h3 className="font-display text-lg font-bold text-[#0B1B4A] mb-1.5">Video Script Blueprint</h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Scene-by-scene narration following the hook-to-assignment rhythm, ready for future automated video production.
                </p>
              </div>
              <div>
                <ClipboardCheck className="w-5 h-5 text-[#65A30D] mb-3" />
                <h3 className="font-display text-lg font-bold text-[#0B1B4A] mb-1.5">Daily Assignment</h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Remember, Understand, Apply, Think, and Creative Activity — with Answer Keys stored strictly behind teacher/admin access.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Admin & Teacher Workflow */}
        <section id="workflow" className="max-w-6xl mx-auto px-6 py-20">
          <div className="grid lg:grid-cols-12 gap-12 items-start">
            <div className="lg:col-span-5">
              <p className="text-xs font-medium text-[#0B1B4A] mb-2">Publishing Pipeline</p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#0B1B4A] tracking-tight mb-4">
                Built for teachers who edit with precision.
              </h2>
              <p className="text-slate-600 leading-relaxed mb-6">
                Upload the official school syllabus, review every extracted chapter and day count, generate content on demand, refine individual sections, track version history, run an 8-point quality check, and publish when ready.
              </p>
              <button
                onClick={openLoginModal}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0B1B4A] text-white text-sm font-medium rounded-lg hover:bg-[#132866] transition-colors cursor-pointer"
              >
                Open Learning Platform
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
              {[
                { icon: FileUp, title: 'Upload official syllabus', desc: 'Reads PDF, DOCX, DOC, XLSX, CSV, PPTX, and TXT strictly as the curriculum source of truth.' },
                { icon: CheckCircle2, title: 'Review chapters & day-wise pacing', desc: 'Adjust estimated days, reorder chapters, add or move lessons, and manage subjects dynamically.' },
                { icon: BookOpen, title: 'One-click AI refinement & version history', desc: 'Simplify, add detail, swap examples, edit manually, and compare saved versions before publishing.' },
                { icon: Cloud, title: 'Role-based security & cross-device sync', desc: 'Students only see published lessons and their own progress; staff unlock draft editors and answer keys.' },
              ].map((item) => (
                <div key={item.title} className="p-5 sm:p-6 flex items-start gap-4">
                  <item.icon className="w-5 h-5 text-[#0284C7] shrink-0 mt-0.5" />
                  <div>
                    <h3 className="font-display font-bold text-[#0B1B4A] mb-1">{item.title}</h3>
                    <p className="text-sm text-slate-600 leading-relaxed">{item.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-white border-t border-slate-200 py-10">
        <div className="max-w-6xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <img
            src="/assets/aistudio/skillx_junior_aa8762b5.png"
            alt="NATTON SkillX Junior"
            referrerPolicy="no-referrer"
            className="h-16 sm:h-20 w-auto object-contain"
          />
          <p className="text-xs text-slate-500">
            © 2026 NATTON SkillX Junior · AI Day-Wise Learning Platform for Classes 4–9
          </p>
        </div>
      </footer>

      {/* Start Learning Login Modal */}
      {loginOpen && (
        <div className="fixed inset-0 z-50 bg-[#0B1B4A]/55 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="h-1.5 w-full flex">
              <div className="flex-1 bg-[#0B1B4A]" />
              <div className="flex-1 bg-[#00A8E8]" />
              <div className="flex-1 bg-[#F15A29]" />
              <div className="flex-1 bg-[#7CB518]" />
              <div className="flex-1 bg-[#FBB03B]" />
            </div>

            <div className="p-6 sm:p-7 space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <img
                    src="/assets/aistudio/skillx_junior_aa8762b5.png"
                    alt="NATTON SkillX Junior"
                    referrerPolicy="no-referrer"
                    className="h-16 sm:h-20 w-auto object-contain mb-3"
                  />
                  <h2 className="font-display text-2xl font-bold text-[#0B1B4A]">
                    {authTab === 'signin' ? 'Sign In to Learn' : 'Create Student Account'}
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Access your synced Classes 4–9 lessons, PPTs &amp; assignments on any device.
                  </p>
                </div>
                <button
                  onClick={() => setLoginOpen(false)}
                  className="p-1.5 text-slate-400 hover:text-[#0B1B4A] rounded-lg hover:bg-slate-100 cursor-pointer"
                  aria-label="Close login dialog"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1 p-1 bg-[#EEF4FB] rounded-lg text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('signin');
                    setLocalError(null);
                    setLocalNotice(null);
                    onClearAuthError?.();
                  }}
                  className={`py-2 rounded-md transition-colors cursor-pointer ${
                    authTab === 'signin' ? 'bg-[#0B1B4A] text-white' : 'text-[#0B1B4A]/70 hover:text-[#0B1B4A]'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('signup');
                    setLocalError(null);
                    setLocalNotice(null);
                    onClearAuthError?.();
                  }}
                  className={`py-2 rounded-md transition-colors cursor-pointer ${
                    authTab === 'signup' ? 'bg-[#0B1B4A] text-white' : 'text-[#0B1B4A]/70 hover:text-[#0B1B4A]'
                  }`}
                >
                  Create Account
                </button>
              </div>

              {(localError || authError) && (
                <div className="bg-red-50 border border-red-200 text-red-800 text-xs px-3.5 py-2.5 rounded-lg leading-relaxed">
                  {localError || authError}
                </div>
              )}

              {localNotice && (
                <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs px-3.5 py-2.5 rounded-lg leading-relaxed">
                  {localNotice}
                </div>
              )}

              <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
                {authTab === 'signup' && (
                  <div>
                    <label className="block text-xs font-semibold text-[#0B1B4A] mb-1.5">
                      Full Name
                    </label>
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Student or teacher name"
                      autoComplete="name"
                      className="w-full px-3.5 py-2.5 text-sm bg-[#F8FAFC] border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#00A8E8]/30 focus:border-[#00A8E8]"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-[#0B1B4A] mb-1.5">
                    Username / Email
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      autoComplete="username"
                      className="w-full pl-9 pr-3.5 py-2.5 text-sm bg-[#F8FAFC] border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#00A8E8]/30 focus:border-[#00A8E8]"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-[#0B1B4A]">Password</label>
                    {authTab === 'signin' && (
                      <button
                        type="button"
                        onClick={() => void handleForgotPassword()}
                        disabled={submitting}
                        className="text-xs font-medium text-[#0284C7] hover:underline cursor-pointer disabled:opacity-50"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={authTab === 'signup' ? 'At least 6 characters' : 'Enter password'}
                      autoComplete={authTab === 'signup' ? 'new-password' : 'current-password'}
                      className="w-full pl-9 pr-10 py-2.5 text-sm bg-[#F8FAFC] border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#00A8E8]/30 focus:border-[#00A8E8]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-[#0B1B4A] cursor-pointer"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-[#0B1B4A] text-white text-sm font-semibold rounded-lg hover:bg-[#132866] transition-colors cursor-pointer disabled:opacity-60"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  {authTab === 'signin' ? 'Sign In' : 'Create Account'}
                </button>
              </form>

              <div className="relative flex items-center py-1">
                <div className="flex-1 border-t border-slate-200" />
                <span className="px-3 text-xs text-slate-400">or</span>
                <div className="flex-1 border-t border-slate-200" />
              </div>

              <button
                type="button"
                onClick={() => void onSignInGoogle()}
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2.5 py-2.5 px-4 bg-white border border-slate-300 text-[#0B1B4A] text-sm font-semibold rounded-lg hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-60"
              >
                <span className="w-5 h-5 rounded-full bg-[#0284C7] text-white text-xs font-bold flex items-center justify-center">
                  G
                </span>
                Continue with Google
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
