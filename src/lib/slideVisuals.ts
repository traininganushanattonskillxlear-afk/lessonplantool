import slideActivityImg from '../assets/images/slide_hands_on_activity_1798113859754.jpg';
import slideConceptImg from '../assets/images/slide_how_it_works_1798113861830.jpg';
import slideDefinitionImg from '../assets/images/slide_definition_concept_1798113860287.jpg';
import slideExamplesImg from '../assets/images/slide_real_examples_1798113861610.jpg';
import slideQuestionImg from '../assets/images/slide_class_question_1798113860701.jpg';
import slideStoryImg from '../assets/images/slide_story_illustration_1798113858347.jpg';
import type { PptSlide } from '../types/curriculum.ts';

export type SlideVisualKey =
  | 'story'
  | 'definition'
  | 'concept'
  | 'examples'
  | 'question'
  | 'activity';

export interface SlideVisualMeta {
  key: SlideVisualKey;
  label: string;
  src: string;
  alt: string;
}

export const SLIDE_VISUAL_LIBRARY: Record<SlideVisualKey, SlideVisualMeta> = {
  story: {
    key: 'story',
    label: 'Story & Discovery',
    src: slideStoryImg,
    alt: 'Curious students exploring an open storybook filled with glowing ideas and gears',
  },
  definition: {
    key: 'definition',
    label: 'Concept & Meaning',
    src: slideDefinitionImg,
    alt: 'Friendly mini robot with a magnifying glass, glowing lightbulb, and idea blocks',
  },
  concept: {
    key: 'concept',
    label: 'How It Works',
    src: slideConceptImg,
    alt: 'Colorful gears, sensors, and data blocks flowing smoothly into a glowing computer',
  },
  examples: {
    key: 'examples',
    label: 'Real-World Tools',
    src: slideExamplesImg,
    alt: 'Everyday smart helpers including face unlock phone, smart speaker, leaf scanner, and drone',
  },
  question: {
    key: 'question',
    label: 'Ask the Class',
    src: slideQuestionImg,
    alt: 'Excited students raising their hands with glowing thought bubbles above them',
  },
  activity: {
    key: 'activity',
    label: 'Hands-On Lab',
    src: slideActivityImg,
    alt: 'Students collaborating at a classroom lab table with building blocks, tablet, and mini robot',
  },
};

export const SLIDE_VISUAL_LIST: SlideVisualMeta[] = [
  SLIDE_VISUAL_LIBRARY.story,
  SLIDE_VISUAL_LIBRARY.definition,
  SLIDE_VISUAL_LIBRARY.concept,
  SLIDE_VISUAL_LIBRARY.examples,
  SLIDE_VISUAL_LIBRARY.question,
  SLIDE_VISUAL_LIBRARY.activity,
];

const CYCLE_ORDER: SlideVisualKey[] = [
  'story',
  'definition',
  'concept',
  'examples',
  'question',
  'activity',
];

export function resolveSlideVisualKey(
  slide: Pick<PptSlide, 'slideNumber' | 'title' | 'layoutType' | 'visualCue' | 'bullets' | 'imageKey'>
): SlideVisualKey {
  if (slide.imageKey && slide.imageKey in SLIDE_VISUAL_LIBRARY) {
    return slide.imageKey as SlideVisualKey;
  }

  const layout = String(slide.layoutType || '').toLowerCase();
  const title = String(slide.title || '').toLowerCase();
  const haystack = `${title} ${String(slide.visualCue || '').toLowerCase()} ${(slide.bullets || []).join(' ').toLowerCase()}`;

  if (layout === 'cover' || slide.slideNumber === 1) return 'story';
  if (layout === 'question' || /ask the class|check question|challenge question|bonus challenge/.test(title)) {
    return 'question';
  }
  if (layout === 'answer_key' || /answer key/.test(title)) return 'definition';
  if (layout === 'story' || /story|origin|backstory|once upon|history/.test(title)) return 'story';
  if (layout === 'activity' || /activity|hands-on|lab|assignment|build|project|challenge/.test(title)) {
    return 'activity';
  }
  if (layout === 'example' || /example|real-world|real-life|application/.test(title)) return 'examples';
  if (layout === 'definition' || /definition|key term|what is|meaning/.test(title)) return 'definition';
  if (layout === 'concept' || layout === 'recap' || /how it works|step|feature|myth|fact|recap|takeaway/.test(title)) {
    return 'concept';
  }

  if (/phone|camera|speaker|voice|drone|leaf|robot|smart|app|sensor/.test(haystack)) {
    return 'examples';
  }
  if (/gear|flow|pixel|pattern|data|process|step|pipeline/.test(haystack)) {
    return 'concept';
  }
  if (/book|imagine|problem|inventor|student/.test(haystack)) {
    return 'story';
  }

  return CYCLE_ORDER[(Math.max(1, slide.slideNumber) - 1) % CYCLE_ORDER.length];
}

export function resolveSlideVisual(slide: PptSlide): { src: string; alt: string; label: string; key: SlideVisualKey } {
  const key = resolveSlideVisualKey(slide);
  const meta = SLIDE_VISUAL_LIBRARY[key];
  if (slide.imageUrl && (slide.imageUrl.startsWith('data:image/') || slide.imageUrl.startsWith('/'))) {
    return {
      key,
      label: 'Custom Image',
      src: slide.imageUrl,
      alt: slide.title || meta.alt,
    };
  }
  return meta;
}
