import type { ContentFormat } from '../brand/types';
import type { AspectRatio, DraftOutput, Priority, TaskStatus } from './types';

export const TASK_STATUSES: readonly TaskStatus[] = [
  'idea',
  'brief',
  'drafting',
  'review',
  'approved',
  'scheduled',
  'published',
  'rejected',
];
export const STATUS_LABELS: Readonly<Record<TaskStatus, string>> = {
  idea: 'Idea',
  brief: 'Brief',
  drafting: 'Redactando',
  review: 'En revisión',
  approved: 'Aprobada',
  scheduled: 'Programada',
  published: 'Publicada',
  rejected: 'Rechazada',
};
export const PRIORITIES: readonly Priority[] = ['high', 'med', 'low'];
export const PRIORITY_LABELS: Readonly<Record<Priority, string>> = {
  high: 'Alta',
  med: 'Media',
  low: 'Baja',
};

export const TASK_MAX_BYTES = 153_600;
export const DRAFT_MAX_BYTES = 49_152;
export const VERSION_RESERVE_BYTES = 81_920;
export const TASK_LIMITS = {
  title: 120,
  brief: 2000,
  tags: 10,
  tag: 30,
  feedback: 1000,
  note: 1000,
  url: 2048,
  versions: 20,
  tasks: 200,
  taskBytes: TASK_MAX_BYTES,
} as const;

export const DRAFT_LIMITS = {
  text: 6000,
  caption: 6000,
  post: 1000,
  posts: 50,
  title: 200,
  hook: 300,
  cta: 300,
  beat: 500,
  beats: 20,
  slideTitle: 120,
  slideBody: 600,
  slides: 400,
  hashtag: 100,
  hashtags: 80,
  durationSec: 86_400,
  total: 12_000,
  notes: 6,
  note: 1200,
  notesBytes: 12_288,
} as const;

export const DRAFT_KIND: Readonly<Record<ContentFormat, DraftOutput['kind']>> = {
  reel: 'video',
  carousel: 'carousel',
  story: 'video',
  post: 'text',
  short: 'video',
  video: 'video',
  thread: 'thread',
};
export const DEFAULT_ASPECT_RATIO: Readonly<Record<ContentFormat, AspectRatio | null>> = {
  reel: '9:16',
  carousel: '1:1',
  story: '9:16',
  post: null,
  short: '9:16',
  video: '16:9',
  thread: null,
};
