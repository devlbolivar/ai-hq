import { expect, it } from 'vitest';
import {
  countGraphemes,
  countHashtags,
  extractHashtags,
  publishedFields,
  taskByteSize,
} from '../../src/content/text';
import type { ContentTask, DraftOutput } from '../../src/content/types';

declare const TextEncoder: new () => { encode(text: string): Uint8Array };

it.each([
  ['hola', 4],
  ['é', 1],
  ['e\u0301', 1],
  ['👨‍👩‍👧‍👦', 1],
  ['🇨🇱🇲🇽', 2],
  ['a\n\nb', 4],
  ['', 0],
])('measures %j in graphemes', (value, count) => {
  expect(countGraphemes(value)).toBe(count);
});

it('finds all hashtag appearances on an NFC copy outside URLs', () => {
  expect(
    extractHashtags(
      '#cafe\u0301_2 #1 #1 a#b ## ##doble https://x.com/#ancla HTTPS://x.com/#otro\n#日本語',
    ),
  ).toEqual(['#café_2', '#1', '#1', '#日本語']);
});

const video = {
  kind: 'video',
  title: 'Un título #marca',
  hook: '#guion',
  beats: ['Texto'],
  cta: 'Lee más',
  durationSec: 30,
  aspectRatio: '9:16',
  caption: 'Descripción #marca',
  hashtags: ['#marca', '#otro'],
} as const satisfies DraftOutput;

it('publishes YouTube title and description, but publishes only the caption on other video networks', () => {
  const text = 'Descripción #marca\n\n#marca #otro';
  expect(publishedFields('youtube', video)).toEqual([
    { field: 'title', text: 'Un título #marca' },
    { field: 'description', text },
  ]);
  expect(publishedFields('instagram', video)).toEqual([{ field: 'caption', text }]);
  expect(countHashtags('youtube', video)).toBe(4);
  expect(countHashtags('instagram', video)).toBe(3);
});

it('appends the hashtag list to the last thread post and counts repetitions', () => {
  const thread = { kind: 'thread', posts: ['Uno #sí', 'Dos'], hashtags: ['#sí'] } as const;
  expect(publishedFields('x', thread)).toEqual([
    { field: 'posts.0', text: 'Uno #sí' },
    { field: 'posts.1', text: 'Dos\n\n#sí' },
  ]);
  expect(countHashtags('x', thread)).toBe(2);
});

it('publishes text and carousel captions without an extra separator when the list is empty', () => {
  expect(
    publishedFields('x', { kind: 'text', text: 'Texto', aspectRatio: null, hashtags: [] }),
  ).toEqual([{ field: 'text', text: 'Texto' }]);
  expect(
    publishedFields('instagram', {
      kind: 'carousel',
      slides: [{ title: '#slide', body: '' }],
      aspectRatio: '1:1',
      caption: 'Texto',
      hashtags: ['#sí'],
    }),
  ).toEqual([{ field: 'caption', text: 'Texto\n\n#sí' }]);
});

it('measures the compact UTF-8 JSON of a task including Unicode and escapes', () => {
  const task: ContentTask = {
    id: '9cef38bc-4e56-4c55-a647-62327fb3f70c',
    title: 'Árbol 🌳',
    brief: '',
    platform: 'x',
    format: 'post',
    pillar: '',
    priority: 'med',
    status: 'idea',
    assigneeId: null,
    blocked: null,
    outputs: [],
    approvedVersion: null,
    feedback: [],
    handoffs: [],
    dueDate: null,
    tags: ['línea\nentre "comillas"'],
    schedule: null,
    published: null,
    history: [{ from: null, to: 'idea', at: '2026-11-29T00:00:00Z' }],
    createdAt: '2026-11-29T00:00:00Z',
    updatedAt: '2026-11-29T00:00:00Z',
  };
  expect(taskByteSize(task)).toBe(new TextEncoder().encode(JSON.stringify(task)).length);
  expect(taskByteSize(task)).toBeGreaterThan(JSON.stringify(task).length);
});
