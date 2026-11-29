import { expect, it } from 'vitest';
import { NETWORK_FORMATS, NETWORKS } from '../../src/brand/catalog';
import type { ContentFormat } from '../../src/brand/types';
import { DRAFT_KIND } from '../../src/content/catalog';
import {
  buildProvisionalDraft,
  validateDraftOutput,
  validateDraftNotes,
} from '../../src/content/draft';
import { checkDraft } from '../../src/content/rules';
import type { DraftOutput, DraftRequest } from '../../src/content/types';

const post = { kind: 'text', text: 'Hola', hashtags: [], aspectRatio: null } as const;
const thread = { kind: 'thread', posts: ['Hola'], hashtags: [] } as const;
const video = {
  kind: 'video',
  title: '',
  hook: 'Hola',
  beats: ['Paso'],
  cta: 'Lee más',
  durationSec: 1,
  aspectRatio: '9:16',
  caption: '',
  hashtags: [],
} as const;
const carousel = {
  kind: 'carousel',
  slides: [{ title: '', body: '' }],
  aspectRatio: '1:1',
  caption: '',
  hashtags: [],
} as const;

const boundaries: readonly [ContentFormat, readonly (string | number)[], unknown, unknown][] = [
  ['post', ['text'], { ...post, text: 'é'.repeat(6000) }, { ...post, text: 'é'.repeat(6001) }],
  ['post', ['text'], post, { ...post, text: ' ' }],
  ['post', ['aspectRatio'], { ...post, aspectRatio: '4:5' }, { ...post, aspectRatio: '3:4' }],
  [
    'post',
    ['hashtags'],
    { ...post, hashtags: Array(80).fill('#a') },
    { ...post, hashtags: Array(81).fill('#a') },
  ],
  [
    'post',
    ['hashtags', 0],
    { ...post, hashtags: ['#' + 'é'.repeat(100)] },
    { ...post, hashtags: ['#' + 'é'.repeat(101)] },
  ],
  ['post', ['hashtags', 0], { ...post, hashtags: ['#1'] }, { ...post, hashtags: ['#a b'] }],
  [
    'thread',
    ['posts'],
    { ...thread, posts: Array(50).fill('a') },
    { ...thread, posts: Array(51).fill('a') },
  ],
  ['thread', ['posts'], thread, { ...thread, posts: [] }],
  [
    'thread',
    ['posts', 0],
    { ...thread, posts: ['a'.repeat(1000)] },
    { ...thread, posts: ['a'.repeat(1001)] },
  ],
  ['thread', ['posts', 0], thread, { ...thread, posts: [''] }],
  ['video', ['title'], { ...video, title: 'a'.repeat(200) }, { ...video, title: 'a'.repeat(201) }],
  [
    'video',
    ['caption'],
    { ...video, caption: 'a'.repeat(6000) },
    { ...video, caption: 'a'.repeat(6001) },
  ],
  ['video', ['hook'], { ...video, hook: 'a'.repeat(300) }, { ...video, hook: 'a'.repeat(301) }],
  ['video', ['hook'], video, { ...video, hook: '' }],
  ['video', ['cta'], { ...video, cta: 'a'.repeat(300) }, { ...video, cta: 'a'.repeat(301) }],
  ['video', ['cta'], video, { ...video, cta: '' }],
  [
    'video',
    ['beats'],
    { ...video, beats: Array(20).fill('a') },
    { ...video, beats: Array(21).fill('a') },
  ],
  ['video', ['beats'], video, { ...video, beats: [] }],
  [
    'video',
    ['beats', 0],
    { ...video, beats: ['a'.repeat(500)] },
    { ...video, beats: ['a'.repeat(501)] },
  ],
  ['video', ['beats', 0], video, { ...video, beats: [''] }],
  ['video', ['durationSec'], { ...video, durationSec: 86_400 }, { ...video, durationSec: 86_401 }],
  ['video', ['durationSec'], video, { ...video, durationSec: 0 }],
  ['video', ['durationSec'], video, { ...video, durationSec: 1.5 }],
  ['video', ['aspectRatio'], video, { ...video, aspectRatio: null }],
  [
    'carousel',
    ['slides'],
    { ...carousel, slides: Array(400).fill(carousel.slides[0]) },
    { ...carousel, slides: Array(401).fill(carousel.slides[0]) },
  ],
  ['carousel', ['slides'], carousel, { ...carousel, slides: [] }],
  [
    'carousel',
    ['slides', 0, 'title'],
    { ...carousel, slides: [{ title: 'a'.repeat(120), body: '' }] },
    { ...carousel, slides: [{ title: 'a'.repeat(121), body: '' }] },
  ],
  [
    'carousel',
    ['slides', 0, 'body'],
    { ...carousel, slides: [{ title: '', body: 'a'.repeat(600) }] },
    { ...carousel, slides: [{ title: '', body: 'a'.repeat(601) }] },
  ],
  [
    'carousel',
    ['caption'],
    { ...carousel, caption: 'a'.repeat(6000) },
    { ...carousel, caption: 'a'.repeat(6001) },
  ],
];
it.each(boundaries)('validates %s structural bounds at %j', (format, path, inside, outside) => {
  expect(validateDraftOutput(format, inside)).toEqual([]);
  expect(validateDraftOutput(format, outside)).toEqual([expect.objectContaining({ path })]);
});

it('reports kind, malformed fields, combined graphemes, and independent UTF-8 limits', () => {
  expect(validateDraftOutput('post', video)[0]?.path).toEqual(['kind']);
  expect(validateDraftOutput('post', null)[0]?.path).toEqual([]);
  expect(
    validateDraftOutput('post', { ...post, text: 123, hashtags: {} }).map(({ path }) => path),
  ).toEqual([['text'], ['hashtags']]);
  expect(validateDraftOutput('carousel', { ...carousel, slides: [false] })[0]?.path).toEqual([
    'slides',
    0,
  ]);
  const posts = Array(12).fill('a'.repeat(1000));
  expect(validateDraftOutput('thread', { ...thread, posts })).toEqual([]);
  expect(validateDraftOutput('thread', { ...thread, posts: [...posts, 'a'] })[0]?.path).toEqual([]);
  const heavy = 'a' + '\u0301'.repeat(24_575);
  expect(validateDraftOutput('post', { ...post, text: heavy })[0]?.path).toEqual([]);
});

it('validates notes individually and as a compact UTF-8 list', () => {
  expect(validateDraftNotes([])).toEqual([]);
  expect(validateDraftNotes(Array(6).fill('a'.repeat(1200)))).toEqual([]);
  expect(validateDraftNotes(Array(7).fill('a'))[0]?.path).toEqual(['notes']);
  expect(validateDraftNotes(['a'.repeat(1201), ' ']).map(({ path }) => path)).toEqual([
    ['notes', 0],
    ['notes', 1],
  ]);
  expect(validateDraftNotes(['é' + '\u0301'.repeat(6144)])[0]?.path).toEqual(['notes']);
  expect(validateDraftNotes(null)[0]?.path).toEqual(['notes']);
});

const request: DraftRequest = {
  task: {
    title: 'Una idea',
    brief: 'Prepara una pieza sobre árboles y paisaje.',
    pillar: 'Medio ambiente',
    platform: 'instagram',
    format: 'reel',
  },
  agent: { id: 'scriptwriter', name: 'Scriptwriter', role: 'Guionista' },
  previous: null,
  feedback: [],
  handoff: null,
};

it.each(NETWORKS.flatMap(({ id }) => NETWORK_FORMATS[id].map((format) => [id, format] as const)))(
  'builds a deterministic, structurally valid and compliant %s %s draft',
  (platform, format) => {
    const input = Object.freeze({
      ...request,
      task: Object.freeze({ ...request.task, platform, format }),
    });
    const { content, notes } = buildProvisionalDraft(input);
    expect(buildProvisionalDraft(input)).toEqual({ content, notes });
    expect(content.kind).toBe(DRAFT_KIND[format]);
    expect(content.hashtags).toEqual(['#Medioambiente', '#' + format]);
    expect(validateDraftOutput(format, content)).toEqual([]);
    expect(checkDraft(platform, format, content)).toEqual([]);
    expect(notes).toEqual(['[Borrador simulado de Scriptwriter]']);
    expect(content).not.toHaveProperty('notes');
  },
);

it('preserves the latest feedback and handoff provenance, and shortens a hook without cutting its title', () => {
  const previous = Object.freeze({ ...post, text: 'Primera línea\nSegunda línea' });
  const input = Object.freeze({
    ...request,
    previous,
    feedback: Object.freeze(['Primero', 'Hook más corto']),
    handoff: Object.freeze({ fromVersion: 2, fromAgentName: 'Copywriter', note: 'Cuida el tono' }),
  });
  const original = buildProvisionalDraft(request).content as Extract<
    DraftOutput,
    { kind: 'video' }
  >;
  const { content, notes } = buildProvisionalDraft(input);
  expect(content).toMatchObject({ hook: request.task.title });
  expect(original.hook.length).toBeGreaterThan(request.task.title.length);
  expect(notes).toEqual([
    '[Borrador simulado de Scriptwriter]',
    'Parte de la versión 2 de Copywriter: Primera línea',
    'Nota: Cuida el tono',
    'Cambios aplicados: Hook más corto',
    'Cambios anteriores mantenidos: 1',
  ]);
  expect(
    buildProvisionalDraft({ ...input, handoff: { ...input.handoff, note: '' } }).notes,
  ).toEqual(notes.filter((note) => !note.startsWith('Nota:')));
});

it('keeps feedback notes bounded with 19 changes and copies no invented facts to content', () => {
  const feedback = Array.from({ length: 19 }, () => 'é'.repeat(1000));
  const { notes } = buildProvisionalDraft({ ...request, feedback });
  expect(notes).toEqual([
    '[Borrador simulado de Scriptwriter]',
    'Cambios aplicados: ' + feedback[18],
    'Cambios anteriores mantenidos: 18',
  ]);
  expect(validateDraftNotes(notes)).toEqual([]);
  for (const topic of [
    'agua',
    'tierra',
    'viento',
    'luz',
    'cielo',
    'sol',
    'luna',
    'lluvia',
    'mar',
    'río',
  ]) {
    const { content } = buildProvisionalDraft({
      ...request,
      task: { ...request.task, title: topic, brief: 'Explora ' + topic },
    });
    expect(
      JSON.stringify(content, (key, value: unknown) =>
        key === 'durationSec' || key === 'aspectRatio' ? undefined : value,
      ).replaceAll('"', ''),
    ).not.toMatch(/[\d%«»“”]/);
  }
});

it('uses ellipsis for long text while keeping the video hook title and its draft valid', () => {
  const title = '🌳'.repeat(60);
  const brief = 'é'.repeat(2000);
  const { content } = buildProvisionalDraft({
    ...request,
    task: { ...request.task, platform: 'x', format: 'video', title, brief, pillar: '' },
  });
  expect(content).toMatchObject({
    hook: expect.stringContaining(title),
    caption: expect.stringMatching(/…$/),
    hashtags: ['#video'],
  });
  expect(validateDraftOutput('video', content)).toEqual([]);
  expect(checkDraft('x', 'video', content)).toEqual([]);
});

it('measures Unicode hashtag words in graphemes and requires stored text to be trimmed', () => {
  const decomposed = 'e\u0301'.repeat(100);
  expect(validateDraftOutput('post', { ...post, hashtags: ['#' + decomposed] })).toEqual([]);
  expect(
    validateDraftOutput('post', { ...post, hashtags: ['#' + decomposed + 'a'] })[0]?.path,
  ).toEqual(['hashtags', 0]);
  expect(validateDraftOutput('post', { ...post, text: ' Hola ' })[0]?.path).toEqual(['text']);
  expect(validateDraftNotes([' Hola '])[0]?.path).toEqual(['notes', 0]);
});

it('preserves literal feedback and notes when escaping the handoff excerpt would exhaust its byte budget', () => {
  const feedback = 'Feedback ' + '\u0000'.repeat(991);
  const note = 'Nota ' + '\u0001'.repeat(995);
  const previous = { ...post, text: 'Inicio ' + '\u0002'.repeat(850) };
  const { notes } = buildProvisionalDraft({
    ...request,
    previous,
    feedback: [feedback],
    handoff: { fromVersion: 2, fromAgentName: 'Copywriter', note },
  });
  expect(notes[1]).toMatch(/^Parte de la versión 2 de Copywriter: Inicio .*…$/u);
  expect(notes.slice(2)).toEqual(['Nota: ' + note, 'Cambios aplicados: ' + feedback]);
  expect(validateDraftNotes(notes)).toEqual([]);
});

it.each([
  [{ kind: 'thread', posts: ['Primera\nSegunda'], hashtags: [] }, 'Primera'],
  [{ ...carousel, slides: [{ title: '', body: 'Cuerpo' }] }, 'Cuerpo'],
  [{ ...carousel, caption: 'Texto de portada\nSegundo párrafo' }, 'Texto de portada'],
  [{ ...video, title: 'Título' }, 'Título'],
  [video, 'Hola'],
  [null, ''],
] as const)('takes the first available line from the handoff draft %j', (previous, opening) => {
  const { notes } = buildProvisionalDraft({
    ...request,
    previous,
    handoff: { fromVersion: 1, fromAgentName: 'Copywriter', note: '' },
  });
  expect(notes[1]).toBe('Parte de la versión 1 de Copywriter:' + (opening ? ' ' + opening : ''));
});

it('adds no generated hashtags when the Instagram caption already has five', () => {
  const { content } = buildProvisionalDraft({
    ...request,
    task: { ...request.task, brief: 'Usa #agua #luz #cielo #mar #bosque' },
  });
  expect(content).toMatchObject({
    caption: expect.stringContaining('#agua #luz #cielo #mar #bosque'),
    hashtags: [],
  });
  expect(checkDraft('instagram', 'reel', content)).toEqual([]);
});
