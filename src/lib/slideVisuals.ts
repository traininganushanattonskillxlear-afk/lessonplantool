import slideActivityImg from '../assets/images/slide_hands_on_activity_1798113859754.jpg';
import slideConceptImg from '../assets/images/slide_how_it_works_1798113861830.jpg';
import slideDefinitionImg from '../assets/images/slide_definition_concept_1798113860287.jpg';
import slideExamplesImg from '../assets/images/slide_real_examples_1798113861610.jpg';
import slideQuestionImg from '../assets/images/slide_class_question_1798113860701.jpg';
import slideStoryImg from '../assets/images/slide_story_illustration_1798113858347.jpg';
import topicVisionImg from '../assets/images/topic_computer_vision_1798258363431.jpg';
import topicSpeechImg from '../assets/images/topic_speech_voice_1798258363593.jpg';
import topicMlDataImg from '../assets/images/topic_ml_data_1798258365023.jpg';
import topicRoboticsImg from '../assets/images/topic_robotics_sensors_1798258366539.jpg';
import topicGenaiImg from '../assets/images/topic_genai_creative_1798258365333.jpg';
import topicEthicsImg from '../assets/images/topic_ai_ethics_safety_1798258364438.jpg';
import type { PptSlide } from '../types/curriculum.ts';

export type SlideVisualKey =
  | 'story'
  | 'definition'
  | 'concept'
  | 'examples'
  | 'question'
  | 'activity'
  | 'vision'
  | 'speech'
  | 'ml_data'
  | 'robotics'
  | 'genai'
  | 'ethics';

export interface SlideVisualMeta {
  key: SlideVisualKey;
  label: string;
  src: string;
  alt: string;
}

export const SLIDE_VISUAL_LIBRARY: Record<SlideVisualKey, SlideVisualMeta> = {
  vision: {
    key: 'vision',
    label: 'Vision & Pixels',
    src: topicVisionImg,
    alt: 'Smiling student using a camera and magnifying glass to inspect colorful pixels revealing a puppy, leaf, and flower',
  },
  speech: {
    key: 'speech',
    label: 'Voice & Speech',
    src: topicSpeechImg,
    alt: 'Happy child speaking into a microphone with colorful sound waves flowing into a smart speaker',
  },
  ml_data: {
    key: 'ml_data',
    label: 'Data & ML',
    src: topicMlDataImg,
    alt: 'Friendly robot sorting colorful stars, triangles, circles, and apples into labeled baskets',
  },
  robotics: {
    key: 'robotics',
    label: 'Robots & Sensors',
    src: topicRoboticsImg,
    alt: 'Classroom robot waving beside a student with a tablet and a friendly mini quadcopter',
  },
  genai: {
    key: 'genai',
    label: 'Creative AI',
    src: topicGenaiImg,
    alt: 'Two excited kids beside a glowing cloud laptop creating colorful paintings, music notes, and ideas',
  },
  ethics: {
    key: 'ethics',
    label: 'Safety & Ethics',
    src: topicEthicsImg,
    alt: 'Protective shield with a friendly padlock between diverse kids, a helper robot, and a balanced fairness scale',
  },
  story: {
    key: 'story',
    label: 'Story & Hook',
    src: slideStoryImg,
    alt: 'Curious students exploring an open storybook filled with glowing ideas and gears',
  },
  definition: {
    key: 'definition',
    label: 'Key Concept',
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
    label: 'Real Examples',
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
  SLIDE_VISUAL_LIBRARY.vision,
  SLIDE_VISUAL_LIBRARY.speech,
  SLIDE_VISUAL_LIBRARY.ml_data,
  SLIDE_VISUAL_LIBRARY.robotics,
  SLIDE_VISUAL_LIBRARY.genai,
  SLIDE_VISUAL_LIBRARY.ethics,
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

function matchTopicVisualKey(haystack: string): SlideVisualKey | null {
  if (/\b(vision|pixel|pixels|camera|photo|picture|image|face unlock|scanner|scan|leaf|object detection|eyes|rgb)\b/.test(haystack)) {
    return 'vision';
  }
  if (/\b(speech|voice|sound|audio|microphone|mic|caption|whisper|accent|smart speaker|alexa|siri|listen|nlp|language)\b/.test(haystack)) {
    return 'speech';
  }
  if (/\b(machine learning|training|train data|dataset|label|pattern|sort|sorting|classify|classification|prediction|algorithm|model|regression|clustering|data)\b/.test(haystack)) {
    return 'ml_data';
  }
  if (/\b(robot|robots|robotics|drone|quadcopter|sensor|sensors|motor|actuator|autonomous|self-driving|automation|hardware)\b/.test(haystack)) {
    return 'robotics';
  }
  if (/\b(generative|genai|prompt|prompts|chatbot|chatgpt|gemini|llm|story generator|art generator|music generator|creative ai|compose|draw|write)\b/.test(haystack)) {
    return 'genai';
  }
  if (/\b(ethic|ethics|ethical|safety|safe|privacy|private|bias|fair|fairness|responsible|deepfake|scam|security|trust|permission|protect)\b/.test(haystack)) {
    return 'ethics';
  }
  return null;
}

export function resolveSlideVisualKey(
  slide: Pick<PptSlide, 'slideNumber' | 'title' | 'layoutType' | 'visualCue' | 'bullets' | 'imageKey'>
): SlideVisualKey {
  if (slide.imageKey && slide.imageKey in SLIDE_VISUAL_LIBRARY) {
    return slide.imageKey as SlideVisualKey;
  }

  const layout = String(slide.layoutType || '').toLowerCase();
  const title = String(slide.title || '').toLowerCase();
  const haystack = `${title} ${String(slide.visualCue || '').toLowerCase()} ${(slide.bullets || []).join(' ').toLowerCase()}`;

  // Always show class Q&A cartoon on dedicated question slides & concept cartoon on answer key
  if (layout === 'question' || /ask the class|check question|challenge question|bonus challenge/.test(title)) {
    return 'question';
  }
  if (layout === 'answer_key' || /answer key/.test(title)) return 'definition';

  // Prioritize topic-specific cartoon art so every deck reflects its actual subject matter
  const topicMatch = matchTopicVisualKey(title) || matchTopicVisualKey(haystack);
  if (topicMatch && layout !== 'story' && layout !== 'activity') {
    return topicMatch;
  }

  if (layout === 'cover' || slide.slideNumber === 1) return topicMatch || 'story';
  if (layout === 'story' || /story|origin|backstory|once upon|history/.test(title)) return 'story';
  if (layout === 'activity' || /activity|hands-on|lab|assignment|build|project|challenge/.test(title)) {
    return 'activity';
  }
  if (layout === 'example' || /example|real-world|real-life|application/.test(title)) return topicMatch || 'examples';
  if (layout === 'definition' || /definition|key term|what is|meaning/.test(title)) return topicMatch || 'definition';
  if (layout === 'concept' || layout === 'recap' || /how it works|step|feature|myth|fact|recap|takeaway/.test(title)) {
    return topicMatch || 'concept';
  }

  return topicMatch || CYCLE_ORDER[(Math.max(1, slide.slideNumber) - 1) % CYCLE_ORDER.length];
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
