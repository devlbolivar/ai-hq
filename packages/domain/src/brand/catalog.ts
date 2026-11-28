import type {
  BrandKit,
  ContentFormat,
  LanguageId,
  NetworkId,
  NetworkProfile,
  Objective,
} from './types';

export interface NetworkEntry {
  readonly id: NetworkId;
  readonly name: string;
  readonly handleMax: number;
}

export const NETWORKS: readonly NetworkEntry[] = [
  { id: 'instagram', name: 'Instagram', handleMax: 30 },
  { id: 'tiktok', name: 'TikTok', handleMax: 24 },
  { id: 'youtube', name: 'YouTube', handleMax: 30 },
  { id: 'linkedin', name: 'LinkedIn', handleMax: 100 },
  { id: 'x', name: 'X', handleMax: 15 },
];

export const NETWORK_FORMATS: Readonly<Record<NetworkId, readonly ContentFormat[]>> = {
  instagram: ['reel', 'carousel', 'story', 'post'],
  tiktok: ['short', 'carousel'],
  youtube: ['video', 'short', 'post'],
  linkedin: ['post', 'carousel', 'video'],
  x: ['post', 'thread', 'video'],
};

export const FORMAT_LABELS: Readonly<Record<ContentFormat, string>> = {
  reel: 'Reel',
  carousel: 'Carrusel',
  story: 'Story',
  post: 'Post',
  short: 'Short',
  video: 'Video',
  thread: 'Hilo',
};

export const LANGUAGES: readonly { readonly id: LanguageId; readonly name: string }[] = [
  { id: 'es', name: 'Español' },
  { id: 'en', name: 'Inglés' },
  { id: 'pt', name: 'Portugués' },
  { id: 'fr', name: 'Francés' },
  { id: 'de', name: 'Alemán' },
  { id: 'it', name: 'Italiano' },
];

export const OBJECTIVES: readonly { readonly id: Objective; readonly name: string }[] = [
  { id: 'reach', name: 'Alcance' },
  { id: 'community', name: 'Comunidad' },
  { id: 'traffic', name: 'Tráfico' },
  { id: 'leads', name: 'Leads' },
  { id: 'sales', name: 'Ventas' },
  { id: 'authority', name: 'Autoridad' },
];

export const BRAND_LIMITS = {
  niche: 120,
  audience: 500,
  voiceDescription: 500,
  example: 280,
  examples: 10,
  pillar: 60,
  pillars: 8,
  cta: 120,
  ctas: 10,
  bannedWord: 40,
  bannedWords: 50,
  linkUrl: 2048,
  linkLabel: 60,
  links: 10,
  languages: 6,
  frequencyMin: 1,
  frequencyMax: 21,
} as const;

const EMPTY_PROFILE: NetworkProfile = {
  active: false,
  handle: '',
  objective: null,
  frequency: null,
  formats: [],
};

export const EMPTY_BRAND_KIT: BrandKit = {
  niche: '',
  audience: '',
  voice: { description: '', doExamples: [], dontExamples: [] },
  pillars: [],
  ctas: [],
  bannedWords: [],
  links: [],
  languages: [],
  networks: {
    instagram: EMPTY_PROFILE,
    tiktok: EMPTY_PROFILE,
    youtube: EMPTY_PROFILE,
    linkedin: EMPTY_PROFILE,
    x: EMPTY_PROFILE,
  },
};
