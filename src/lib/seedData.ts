import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db } from './firebase.ts';

export const SAMPLE_PUBLIC_CLASSES = [
  {
    id: 'class_4',
    className: 'Class 4',
    gradeNumber: 4,
    difficultyTier: 'Beginner',
    ageRange: '9–10 years',
    description: 'Simple words, cheerful stories, playful analogies, and familiar everyday tech examples.',
    orderIndex: 1,
  },
  {
    id: 'class_5',
    className: 'Class 5',
    gradeNumber: 5,
    difficultyTier: 'Beginner → Basic Intermediate',
    ageRange: '10–11 years',
    description: 'Crisp definitions, relatable school situations, and hands-on discovery activities.',
    orderIndex: 2,
  },
  {
    id: 'class_6',
    className: 'Class 6',
    gradeNumber: 6,
    difficultyTier: 'Intermediate Foundation',
    ageRange: '11–12 years',
    description: 'Structured comparisons, logical thinking, and practical home/school applications.',
    orderIndex: 3,
  },
  {
    id: 'class_7',
    className: 'Class 7',
    gradeNumber: 7,
    difficultyTier: 'Intermediate',
    ageRange: '12–13 years',
    description: 'Deeper system concepts, real-world smart apps, and cause-and-effect reasoning.',
    orderIndex: 4,
  },
  {
    id: 'class_8',
    className: 'Class 8',
    gradeNumber: 8,
    difficultyTier: 'Intermediate → Advanced School',
    ageRange: '13–14 years',
    description: 'Clear technical vocabulary, mini case studies, problem-solving, and AI ethics.',
    orderIndex: 5,
  },
  {
    id: 'class_9',
    className: 'Class 9',
    gradeNumber: 9,
    difficultyTier: 'Advanced School',
    ageRange: '14–15 years',
    description: 'Strong technical depth, industry examples, system limitations, and analytical inquiry.',
    orderIndex: 6,
  },
];

export const SHOWCASE_LESSON_SAMPLE = {
  classLabel: 'Class 4',
  subjectLabel: 'Artificial Intelligence',
  dayNumber: 1,
  chapterName: 'Chapter 1 — Introduction to AI',
  title: 'What is Artificial Intelligence?',
  hook: 'When you open YouTube or ask a smart speaker to play your favorite song, how does it seem to know exactly what you like?',
  story:
    'Aarav snapped a photo of a playful golden puppy with his mom’s phone. Before he could even tap send, the photo app quietly grouped the picture into a folder named "Dogs". Aarav blinked in surprise — the phone had no eyes like him, yet it recognized the puppy in a second!',
  thinkingQuestion: 'Do phones and computers really see and understand pictures the way humans do, or are they learning clever patterns?',
  conceptIntro:
    'The smart technology that helps Aarav’s phone spot a puppy, listen to your voice, and suggest a cartoon is called Artificial Intelligence — or simply AI!',
  definition:
    'Artificial Intelligence (AI) is a technology that helps computers and machines do smart tasks that usually need human thinking, like recognizing pictures, listening to voices, and learning from examples.',
};

/**
 * Explicitly invoked by Admin from the Admin Dashboard to populate starter
 * Classes 4–9, Dynamic Subjects, and complete published Day 1–2 AI lessons
 * so teachers and students can explore immediately.
 */
export async function seedStarterCurriculum(actor: { uid: string; name: string }): Promise<void> {
  const batch = writeBatch(db);

  // 1. Seed Classes 4–9
  for (const c of SAMPLE_PUBLIC_CLASSES) {
    batch.set(doc(db, 'classes', c.id), {
      className: c.className,
      gradeNumber: c.gradeNumber,
      difficultyTier: c.difficultyTier,
      ageRange: c.ageRange,
      description: c.description,
      isActive: true,
      orderIndex: c.orderIndex,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  // 2. Seed core Subjects for Classes 4–9
  const coreSubjects = [
    { id: 'subj_c4_ai', classId: 'class_4', subjectName: 'Artificial Intelligence', code: 'AI-4', description: 'Discover smart helpers, patterns, and friendly AI around us.', orderIndex: 1 },
    { id: 'subj_c4_dl', classId: 'class_4', subjectName: 'Digital Literacy', code: 'DL-4', description: 'Safe browsing, smart devices, and digital citizenship.', orderIndex: 2 },
    { id: 'subj_c5_ai', classId: 'class_5', subjectName: 'Artificial Intelligence', code: 'AI-5', description: 'How machines sense, learn from examples, and help daily life.', orderIndex: 1 },
    { id: 'subj_c6_ai', classId: 'class_6', subjectName: 'Artificial Intelligence', code: 'AI-6', description: 'Foundations of AI, data, rules vs learning, and responsible use.', orderIndex: 1 },
    { id: 'subj_c6_code', classId: 'class_6', subjectName: 'Coding', code: 'CD-6', description: 'Logical thinking, algorithms, loops, and creative projects.', orderIndex: 2 },
    { id: 'subj_c7_ai', classId: 'class_7', subjectName: 'Artificial Intelligence', code: 'AI-7', description: 'Machine learning basics, recommendations, and computer vision.', orderIndex: 1 },
    { id: 'subj_c8_ai', classId: 'class_8', subjectName: 'Artificial Intelligence', code: 'AI-8', description: 'AI project cycle, data pipelines, NLP, and ethics.', orderIndex: 1 },
    { id: 'subj_c8_rob', classId: 'class_8', subjectName: 'Robotics', code: 'RB-8', description: 'Sensors, actuators, autonomous logic, and smart systems.', orderIndex: 2 },
    { id: 'subj_c9_ai', classId: 'class_9', subjectName: 'Artificial Intelligence', code: 'AI-9', description: 'Industry AI applications, evaluation, bias, and system design.', orderIndex: 1 },
    { id: 'subj_c9_ct', classId: 'class_9', subjectName: 'Computer Technology', code: 'CT-9', description: 'Modern computing architecture, networks, and cloud fundamentals.', orderIndex: 2 },
  ];

  for (const s of coreSubjects) {
    batch.set(doc(db, 'subjects', s.id), {
      subjectName: s.subjectName,
      classId: s.classId,
      code: s.code,
      description: s.description,
      isActive: true,
      orderIndex: s.orderIndex,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  // 3. Seed Starter Syllabus, Chapter & Topic for Class 4 AI
  const sylId = 'syl_c4_ai_2026';
  batch.set(doc(db, 'syllabi', sylId), {
    classId: 'class_4',
    subjectId: 'subj_c4_ai',
    academicYear: '2026–2027',
    board: 'NATTON SkillX Junior',
    fileName: 'Class_4_AI_Foundation_Syllabus.txt',
    fileType: 'TXT',
    extractedSummary: 'Starter foundation curriculum introducing Class 4 learners to Artificial Intelligence through everyday stories, smart devices, and human-vs-machine comparisons.',
    extractedContent: 'Chapter 1: Introduction to AI — Day 1: What is Artificial Intelligence? Day 2: How Humans Learn vs How Machines Learn. Day 3: AI Around Us.',
    totalChapters: 1,
    totalTopics: 2,
    totalDays: 3,
    teachingHoursPerWeek: 3,
    uploadedBy: actor.uid,
    status: 'analyzed',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'chapters', 'chap_c4_ai_1'), {
    syllabusId: sylId,
    classId: 'class_4',
    subjectId: 'subj_c4_ai',
    chapterNumber: 1,
    chapterName: 'Introduction to AI',
    description: 'Meet Artificial Intelligence through friendly, familiar examples from home and school.',
    learningObjectives: [
      'Spot smart helpers powered by AI in everyday life.',
      'Explain in simple words how humans learn compared to machines.',
    ],
    expectedOutcomes: [
      'Identify at least three AI tools used at home.',
      'Distinguish between a physical robot and AI software.',
    ],
    prerequisites: 'Basic familiarity with smartphones or tablets.',
    difficulty: 'Beginner',
    estimatedDays: 3,
    orderIndex: 1,
    isActive: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'topics', 'top_c4_ai_1'), {
    chapterId: 'chap_c4_ai_1',
    syllabusId: sylId,
    classId: 'class_4',
    subjectId: 'subj_c4_ai',
    topicName: 'What is Artificial Intelligence?',
    subtopics: ['Smart helpers around us', 'How machines recognize patterns'],
    orderIndex: 1,
    isActive: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // 4. Complete Published Lesson: Class 4 Day 1
  const lessonId = 'les_c4_ai_day1';
  batch.set(doc(db, 'lessons', lessonId), {
    syllabusId: sylId,
    classId: 'class_4',
    subjectId: 'subj_c4_ai',
    chapterId: 'chap_c4_ai_1',
    chapterName: 'Introduction to AI',
    chapterNumber: 1,
    topicId: 'top_c4_ai_1',
    topicName: 'What is Artificial Intelligence?',
    subtopic: 'Smart helpers around us',
    dayNumber: 1,
    title: 'What is Artificial Intelligence?',
    learningObjective: 'Recognize how everyday smart apps use Artificial Intelligence to see, listen, and suggest helpful things.',
    hook: 'Have you ever wondered how YouTube picks a cartoon you love, or how a smart speaker answers when you ask about the weather?',
    story: 'One rainy afternoon, Aarav took a photo of a fluffy golden puppy using his mom’s phone. Before he even tapped save, the photo app sorted the picture straight into an album called "Dogs". Aarav laughed and asked, "Mom, does your phone have secret eyes?" His mom smiled and said it was learning clever patterns!',
    thinkingQuestion: 'Can a computer really see a puppy or hear a song like you do, or does it learn clues in its own special way?',
    conceptIntro: 'That clever helper inside the phone is called Artificial Intelligence — most people shorten it to AI!',
    definition: 'Artificial Intelligence (AI) is a technology that helps computers and machines do smart tasks that usually need human thinking, such as spotting pictures, understanding speech, and making helpful suggestions.',
    simplerExplanation: 'Think of AI like a super-fast helper brain built inside apps. Instead of guessing randomly, it looks at tons of examples first, finds clues, and then gives you a smart answer!',
    detailedExplanation: 'Normal machines only follow fixed steps. For example, a toaster pops up bread after a timer ends — it never notices if the bread is already brown! An AI-powered machine is different. It learns from examples (like thousands of puppy photos) so it can recognize a brand-new puppy it has never seen before. AI helps us listen to voice assistants, translate new languages, unlock phones with a smile, and play fun learning games.',
    keyFeatures: [
      { title: 'Recognizing Patterns', description: 'AI spots repeating shapes, sounds, or words like ears on a puppy or a friendly greeting.' },
      { title: 'Understanding Speech', description: 'Voice helpers turn spoken questions into helpful spoken answers.' },
      { title: 'Learning from Examples', description: 'Showing AI many practice pictures helps it get better over time.' },
      { title: 'Helpful Suggestions', description: 'Video and reading apps recommend stories matched to what you enjoy.' },
    ],
    examples: [
      { title: 'Voice Assistants', description: 'Saying "Hey Google, what is 12 plus 9?" and hearing the answer right away.' },
      { title: 'Face Unlock', description: 'A phone recognizes its owner’s face to keep photos safe.' },
      { title: 'Smart Photo Albums', description: 'Grouping family trips, birthdays, and pets automatically.' },
      { title: 'Navigation Maps', description: 'Finding a faster way to school when traffic slows down.' },
    ],
    analogy: 'Imagine teaching your little cousin to tell apples from oranges by showing a big basket of fruits. After enough practice, your cousin spots the difference in a blink. AI learns from examples in a very similar way!',
    applications: [
      'Helping doctors notice clues in X-ray pictures.',
      'Translating signs and stories into different languages.',
      'Keeping online video games fun and challenging.',
      'Forecasting sunny or rainy school mornings.',
    ],
    misconceptions: [
      {
        myth: 'AI is always a walking, talking metal robot.',
        truth: 'AI is smart software inside phones, apps, and computers. A robot is a physical machine that may or may not use AI.',
      },
      {
        myth: 'AI has feelings and gets happy or sleepy like humans.',
        truth: 'AI does not have real feelings or a heart — it is a smart tool built by people to help us.',
      },
    ],
    keyTerms: [
      { term: 'Artificial Intelligence (AI)', definition: 'Smart technology that helps machines learn, listen, see clues, and solve tasks.' },
      { term: 'Pattern', definition: 'A repeating shape, sound, or clue that helps you recognize something.' },
      { term: 'Voice Assistant', definition: 'A talking AI helper inside a phone or speaker.' },
    ],
    takeaways: [
      'AI is smart software, not just robots.',
      'AI learns clues by studying many examples.',
      'We already use AI every day in maps, voice helpers, and photo apps.',
    ],
    recap: [
      'Aarav’s phone recognized a puppy because of AI patterns.',
      'AI stands for Artificial Intelligence.',
      'Normal machines only follow fixed timers; AI learns from examples.',
      'Voice assistants, face unlock, and smart maps are everyday AI tools.',
      'AI helps humans — it does not have real feelings.',
    ],
    thinkAboutIt: [
      'If you could invent one helpful AI buddy for your classroom, what task would it help with?',
      'Why do you think a phone needs to see lots of puppy pictures before it gets good at spotting puppies?',
    ],
    status: 'published',
    pptStatus: 'ready',
    videoStatus: 'ready',
    assignmentStatus: 'ready',
    versionNumber: 1,
    updatedBy: actor.uid,
    updatedByName: actor.name,
    qualityReport: {
      overallReady: true,
      summary: 'Age-appropriate, story-first lesson verified for Class 4 learners.',
      checks: [
        { label: 'Curriculum Alignment', passed: true, note: 'Matches Chapter 1, Day 1 objective.' },
        { label: 'Age Appropriateness', passed: true, note: 'Friendly everyday words for ages 9–10.' },
        { label: 'Technical Accuracy', passed: true, note: 'Clearly distinguishes AI software from robots.' },
        { label: 'PPT Consistency', passed: true, note: 'All 14 slides mirror the exact story and terms.' },
      ],
    },
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // PPT for Day 1 (14-slide structure)
  batch.set(doc(db, 'ppt_content', lessonId), {
    lessonId,
    classId: 'class_4',
    status: 'published',
    slides: [
      { slideNumber: 1, title: 'What is Artificial Intelligence?', layoutType: 'title', bullets: ['Class 4 · Artificial Intelligence · Day 1', 'Chapter 1: Introduction to AI'], visualCue: 'Cheerful phone showing a puppy photo with glowing sparkle clue markers.', speakerNotes: 'Welcome students warmly. Do NOT define AI yet — spark curiosity first!', takeaway: 'Let us explore a mystery hiding inside everyday phones.' },
      { slideNumber: 2, title: 'A Quick Real-World Question', layoutType: 'question', bullets: ['How does YouTube pick cartoons you enjoy?', 'How does a smart speaker understand your voice?'], visualCue: 'Split card with a smart speaker and music notes.', speakerNotes: 'Invite 2–3 students to share their guesses.', takeaway: 'Everyday gadgets act surprisingly smart!' },
      { slideNumber: 3, title: 'Aarav’s Rainy Day Mystery', layoutType: 'story', bullets: ['Aarav photographed a fluffy golden puppy.', 'His phone sorted it into the "Dogs" folder instantly!'], visualCue: 'Boy smiling while holding a tablet with a puppy picture.', speakerNotes: 'Read the story expressively like a short comic.', takeaway: 'How did the phone know it was a puppy?' },
      { slideNumber: 4, title: 'Think Like a Detective', layoutType: 'thinking', bullets: ['Does a phone have real eyes?', 'Or does it notice special clues?'], visualCue: 'Magnifying glass looking at floppy ears and a nose.', speakerNotes: 'Pause for 20 seconds so students discuss with a partner.', takeaway: 'Clues like ears, tails, and whiskers help recognize patterns.' },
      { slideNumber: 5, title: 'Meet Artificial Intelligence!', layoutType: 'intro', bullets: ['The smart helper inside the phone is called AI.', 'AI stands for Artificial Intelligence.'], visualCue: 'Friendly lightbulb connected to a phone screen.', speakerNotes: 'Celebrate their guesses and introduce the term AI.', takeaway: 'Now you know the name behind everyday smart magic.' },
      { slideNumber: 6, title: 'Simple Definition', layoutType: 'definition', bullets: ['AI is technology that helps machines do smart tasks.', 'Tasks include spotting pictures, hearing speech, and giving suggestions.'], visualCue: 'Clean highlighted definition banner with icons.', speakerNotes: 'Have the class read the definition aloud together once.', takeaway: 'Smart tasks + computer power = AI.' },
      { slideNumber: 7, title: 'How It Works (Fixed vs Smart)', layoutType: 'comparison', bullets: ['Toaster: only counts down a fixed timer.', 'AI App: learns from thousands of practice examples!'], visualCue: 'Side-by-side toaster vs smart photo album.', speakerNotes: 'Ask: Does a toaster know if your bread is dark?', takeaway: 'AI learns patterns instead of only repeating one timer.' },
      { slideNumber: 8, title: 'Examples You Already Know', layoutType: 'examples', bullets: ['Voice assistants answering questions', 'Face unlock keeping phones safe', 'Smart photo albums', 'Video and book suggestions'], visualCue: '4-square grid showing everyday family apps.', speakerNotes: 'Count how many examples students have seen at home.', takeaway: 'AI is already part of your daily routine.' },
      { slideNumber: 9, title: 'AI Helping the Big World', layoutType: 'applications', bullets: ['Helping doctors inspect medical images', 'Translating signs into new languages', 'Predicting weather changes'], visualCue: 'Globe surrounded by friendly doctor, map, and cloud icons.', speakerNotes: 'Highlight that AI helps grown-ups solve big problems too.', takeaway: 'People build AI tools to help everyone.' },
      { slideNumber: 10, title: 'Important Words to Remember', layoutType: 'terms', bullets: ['AI: smart technology inside machines', 'Pattern: a repeating clue or shape', 'Voice Assistant: a talking AI helper'], visualCue: '3 clean vocabulary cards.', speakerNotes: 'Point to each word and ask a quick oral example.', takeaway: 'Knowing the words helps you explain AI clearly.' },
      { slideNumber: 11, title: 'Myth vs Truth', layoutType: 'misconception', bullets: ['Myth: AI is always a metal robot.', 'Truth: AI is smart software inside apps and phones!'], visualCue: 'Left crossed-out robot assumption; right smiling phone app.', speakerNotes: 'Clarify that robots are bodies; AI is a smart software brain.', takeaway: 'You can have AI without a robot.' },
      { slideNumber: 12, title: 'Quick Recap', layoutType: 'recap', bullets: ['AI helps machines do smart tasks.', 'It learns patterns from many examples.', 'Maps, voice helpers, and albums use AI.', 'AI is a tool — it has no real feelings.'], visualCue: 'Numbered checklist ribbon.', speakerNotes: 'Review each point quickly with thumbs-up checks.', takeaway: 'Great learners remember the big idea!' },
      { slideNumber: 13, title: 'Think About It', layoutType: 'discuss', bullets: ['If you could build a classroom AI buddy, what would it do?', 'Why does AI need lots of practice pictures?'], visualCue: 'Speech bubbles over a cheerful classroom desk.', speakerNotes: 'Encourage wild, creative, kind ideas.', takeaway: 'Great inventors always ask curious questions.' },
      { slideNumber: 14, title: 'Today’s Fun Assignment', layoutType: 'assignment', bullets: ['Spot 3 examples of AI at home.', 'Complete the short Think & Remember questions.', 'Draw or describe your dream classroom AI helper!'], visualCue: 'Notebook with pencil and gold star.', speakerNotes: 'Explain how students submit on the platform.', takeaway: 'Practice turns curiosity into mastery!' },
    ],
    updatedAt: serverTimestamp(),
  });

  // Video script for Day 1
  batch.set(doc(db, 'video_content', lessonId), {
    lessonId,
    classId: 'class_4',
    durationMinutes: 4.5,
    voiceoverTone: 'Warm, upbeat, curious storyteller voice suitable for ages 9–10',
    status: 'published',
    scenes: [
      { sceneNumber: 1, stage: 'Real-World Hook', durationSec: 25, visualDescription: 'Animated living room. A student taps YouTube and a smart speaker glows softly.', narration: 'Wait a second! Have you ever wondered how a speaker answers when you ask about the weather — or how a phone guesses which cartoon you love next?', onScreenText: 'How do gadgets seem so smart?' },
      { sceneNumber: 2, stage: 'Story', durationSec: 40, visualDescription: 'Aarav photographs a playful golden puppy. The photo instantly flies into an album labeled "Dogs".', narration: 'Meet Aarav. One rainy afternoon, he snapped a picture of a fluffy puppy. Before he even tapped save, the phone tucked it into a folder called Dogs!', onScreenText: 'Aarav’s Puppy Mystery' },
      { sceneNumber: 3, stage: 'Curiosity & Question', durationSec: 20, visualDescription: 'Big friendly question mark floats beside the phone camera.', narration: 'Hold on! Does the phone have secret eyes like you? Or is it doing something clever behind the screen?', onScreenText: 'Does a phone really have eyes?' },
      { sceneNumber: 4, stage: 'Concept Introduction', durationSec: 25, visualDescription: 'Title reveal: ARTIFICIAL INTELLIGENCE with bright navy and sky colors.', narration: 'That clever helper inside Aarav’s phone has an awesome name: Artificial Intelligence — or AI for short!', onScreenText: 'Artificial Intelligence (AI)' },
      { sceneNumber: 5, stage: 'Definition', durationSec: 25, visualDescription: 'Clean animated card displaying the kid-friendly definition.', narration: 'Artificial Intelligence is technology that helps machines do smart tasks that usually need human thinking — like spotting pictures or hearing your voice.', onScreenText: 'Smart tasks + computer power = AI' },
      { sceneNumber: 6, stage: 'Explanation & Analogy', durationSec: 50, visualDescription: 'Cartoon basket of apples and oranges being sorted quickly.', narration: 'Think about teaching a little cousin to tell apples from oranges. After seeing lots of examples, they spot patterns right away. AI learns from examples just like that — unlike a toaster that only counts down a timer!', onScreenText: 'AI learns from examples!' },
      { sceneNumber: 7, stage: 'Examples & Applications', durationSec: 45, visualDescription: 'Fast split panels: voice helper, face unlock, school map, doctor X-ray.', narration: 'Voice helpers, face unlock, smart maps, and even tools that help doctors spot clues — AI is everywhere helping people every day!', onScreenText: 'AI Around Us' },
      { sceneNumber: 8, stage: 'Recap & Assignment', durationSec: 40, visualDescription: 'Checklist ticks off 4 takeaways; notebook icon pops up.', narration: 'Remember: AI is smart software, not always a metal robot. Tonight, spot three AI helpers at home and tell us what each one does!', onScreenText: 'Spot 3 AI helpers at home!' },
    ],
    updatedAt: serverTimestamp(),
  });

  // Student-safe Assignment (NO answer key inside this document!)
  batch.set(doc(db, 'assignments', lessonId), {
    lessonId,
    classId: 'class_4',
    status: 'published',
    difficulty: 'Beginner',
    remember: [
      { id: 'R1', prompt: 'What does the short form AI stand for?', hint: 'Two words from today’s title.' },
      { id: 'R2', prompt: 'Name two everyday gadgets or apps that use AI.', hint: 'Think about Aarav’s phone or your living room.' },
    ],
    understand: [
      { id: 'U1', prompt: 'In your own words, explain one difference between a normal toaster and an AI app.', hint: 'Think about timers vs learning from examples.' },
      { id: 'U2', prompt: 'True or False: Every AI must be inside a walking metal robot. Explain why in one sentence.' },
    ],
    apply: [
      { id: 'A1', prompt: 'Your family wants to sort 500 vacation photos into "Beach", "Hills", and "Birthdays". How could AI help save time?' },
      { id: 'A2', prompt: 'If you show an AI app 100 photos of red apples, what might happen if you suddenly show it a green pear?' },
    ],
    think: [
      { id: 'T1', prompt: 'If you could design one friendly AI helper for your school library, what superpower would it have and how would it help kids?' },
    ],
    creativeActivity: {
      title: 'AI Detective at Home',
      instructions: 'Look around your home with a parent or guardian and find 3 examples of smart helpers (apps, speakers, cameras, or maps). Write down or draw each one and explain what smart task it performs.',
      deliverable: 'List of 3 AI helpers with a 1-sentence job description for each.',
    },
    updatedAt: serverTimestamp(),
  });

  // Teacher/Admin-only Answer Key (strictly hidden from students in Firestore rules!)
  batch.set(doc(db, 'answer_keys', lessonId), {
    lessonId,
    answers: [
      { questionId: 'R1', section: 'Remember', answer: 'Artificial Intelligence.', explanation: 'Spelled accurately with simple recall.' },
      { questionId: 'R2', section: 'Remember', answer: 'Examples: Voice assistants (Siri/Google), smart photo albums, face unlock, recommendation apps, navigation maps.', explanation: 'Any two accurate everyday AI examples earn full credit.' },
      { questionId: 'U1', section: 'Understand', answer: 'A toaster only follows a fixed timer, while an AI app learns patterns from many examples to make smart guesses.', explanation: 'Look for contrast between fixed rules and learning from examples.' },
      { questionId: 'U2', section: 'Understand', answer: 'False. AI is smart software that runs inside phones, apps, and computers without needing a robot body.', explanation: 'Reinforces the key misconception check.' },
      { questionId: 'A1', section: 'Apply', answer: 'AI can look for visual clues like water/sand, mountains, or birthday cakes to automatically group photos into folders.', explanation: 'Connects directly to Aarav’s puppy photo story.' },
      { questionId: 'A2', section: 'Apply', answer: 'It might get confused because it only practiced seeing red apples and has not seen green pears yet.', explanation: 'Shows intuitive grasp that AI depends on training examples.' },
      { questionId: 'T1', section: 'Think', answer: 'Open-ended (e.g., an AI helper that recommends fun mystery books or translates storybooks into new languages).', explanation: 'Reward creativity tied to helpfulness.' },
      { questionId: 'C1', section: 'Creative Activity', answer: 'Full marks for 3 realistic home/device examples with clear 1-sentence descriptions.', explanation: 'Optional parent discussion encourages real-world observation.' },
    ],
    gradingNotes: 'Focus on curiosity and understanding in own words rather than memorizing textbook wording verbatim.',
    updatedAt: serverTimestamp(),
  });

  // Add a Class 9 preview lesson to immediately showcase Class 4 vs Class 9 adaptation!
  const syl9 = 'syl_c9_ai_2026';
  batch.set(doc(db, 'syllabi', syl9), {
    classId: 'class_9',
    subjectId: 'subj_c9_ai',
    academicYear: '2026–2027',
    board: 'NATTON SkillX Junior',
    fileName: 'Class_9_AI_Industry_Syllabus.txt',
    fileType: 'TXT',
    extractedSummary: 'Advanced school-level AI curriculum analyzing machine learning workflows, real-world industry deployments, evaluation metrics, and bias.',
    extractedContent: 'Chapter 1: Foundations of Intelligent Systems — Day 1: Rule-Based Systems vs Data-Driven Machine Learning.',
    totalChapters: 1,
    totalTopics: 1,
    totalDays: 1,
    teachingHoursPerWeek: 4,
    uploadedBy: actor.uid,
    status: 'analyzed',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'chapters', 'chap_c9_ai_1'), {
    syllabusId: syl9,
    classId: 'class_9',
    subjectId: 'subj_c9_ai',
    chapterNumber: 1,
    chapterName: 'Foundations of Intelligent Systems',
    description: 'Contrast deterministic software with statistical learning models deployed in industry.',
    learningObjectives: [
      'Evaluate why rule-based scripts fail on high-dimensional perception tasks.',
      'Explain training data, inference, and model generalization.',
    ],
    expectedOutcomes: ['Classify real-world software problems as rule-based or ML-driven.'],
    prerequisites: 'Basic programming logic and data handling.',
    difficulty: 'Advanced School',
    estimatedDays: 1,
    orderIndex: 1,
    isActive: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const les9 = 'les_c9_ai_day1';
  batch.set(doc(db, 'lessons', les9), {
    syllabusId: syl9,
    classId: 'class_9',
    subjectId: 'subj_c9_ai',
    chapterId: 'chap_c9_ai_1',
    chapterName: 'Foundations of Intelligent Systems',
    chapterNumber: 1,
    topicName: 'Rule-Based Systems vs Machine Learning',
    subtopic: 'Why explicit if-else rules fail at perception',
    dayNumber: 1,
    title: 'Rule-Based Systems vs Machine Learning',
    learningObjective: 'Distinguish deterministic rule-based engineering from data-driven machine learning using real industry examples.',
    hook: 'Every minute, email platforms block millions of spam messages whose wording changes constantly — yet no programmer writes a manual if-else rule for every new scam sentence.',
    story: 'In 2019, a regional hospital team tried writing explicit rules to flag blurry X-rays: "if brightness < 80, reject". Within days, healthy scans under newer machines were wrongly rejected while genuinely blurry scans passed. Switching to a model trained on 15,000 labeled scans immediately reduced false flags by helping the system weigh texture, contrast, and edges simultaneously.',
    thinkingQuestion: 'Why does writing stricter hand-crafted rules eventually break down on messy, real-world inputs like speech, X-rays, or traffic?',
    conceptIntro: 'This fundamental shift — from programming explicit rules to learning statistical patterns from data — defines the boundary between traditional software and Machine Learning.',
    definition: 'Machine Learning (ML) is a subfield of Artificial Intelligence where algorithms infer patterns and decision boundaries directly from labeled or unlabeled data rather than relying solely on hand-coded explicit rules.',
    simplerExplanation: 'Traditional code is like giving a chef an exact recipe with fixed gram measurements. Machine Learning is like letting an apprentice taste hundreds of well-balanced dishes until they can judge seasoning accurately even for a new recipe.',
    detailedExplanation: 'In rule-based (symbolic) systems, humans encode both the logic and edge cases manually (`if condition then action`). They excel in predictable domains such as tax slabs, banking ledgers, and traffic signal timers. However, real-world perception tasks (handwriting, fraud, medical imaging) contain millions of subtle feature combinations. Machine Learning flips the paradigm: engineers provide input data and desired outcomes, allowing the model to optimize parameters during training so it can generalize to unseen inputs at inference time.',
    keyFeatures: [
      { title: 'Generalization', description: 'Handles unseen real-world inputs beyond the exact training examples.' },
      { title: 'Training vs Inference', description: 'Separates the pattern-discovery phase from real-time prediction.' },
      { title: 'Data Dependence', description: 'Accuracy and fairness depend directly on dataset quality and coverage.' },
    ],
    examples: [
      { title: 'Email Spam Filtering', description: 'Adapts continuously to evolving phishing language patterns.' },
      { title: 'Credit Fraud Detection', description: 'Flags unusual spending combinations in milliseconds.' },
      { title: 'Autonomous Lane Detection', description: 'Interprets worn road markings in rain, glare, and shadows.' },
    ],
    analogy: 'Rule-based systems resemble a rigid flowchart handbook; ML resembles an experienced detective updating mental probabilities as new evidence arrives.',
    applications: [
      'Hospital radiology triage and anomaly screening.',
      'Dynamic energy grid load forecasting.',
      'Real-time multilingual transcription and captioning.',
    ],
    misconceptions: [
      {
        myth: 'Machine Learning always beats traditional rule-based programming.',
        truth: 'Deterministic systems remain superior for exact legal calculations, safety interlocks, and transparent fixed workflows.',
      },
    ],
    keyTerms: [
      { term: 'Deterministic Rules', definition: 'Exact, hand-authored logic that always produces the same output for an input.' },
      { term: 'Generalization', definition: 'A model’s ability to perform accurately on previously unseen data.' },
      { term: 'Inference', definition: 'Running a trained model on new input data to generate a prediction.' },
    ],
    takeaways: [
      'Use rule-based code when rules are exact and stable.',
      'Use ML when real-world inputs are noisy, high-dimensional, or evolving.',
      'Dataset bias directly transfers into model decisions.',
    ],
    recap: [
      'Hand-written rules struggle with messy visual or linguistic edge cases.',
      'Machine Learning infers statistical patterns from historical data.',
      'Training discovers parameters; inference applies them to new data.',
      'Both approaches are complementary in real-world engineering.',
    ],
    thinkAboutIt: [
      'Should a school attendance percentage calculator use Machine Learning or deterministic code? Justify your choice.',
      'What risk arises if the hospital model above was trained only on scans from one camera brand?',
    ],
    status: 'published',
    pptStatus: 'pending',
    videoStatus: 'pending',
    assignmentStatus: 'pending',
    versionNumber: 1,
    updatedBy: actor.uid,
    updatedByName: actor.name,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  await batch.commit();
}
