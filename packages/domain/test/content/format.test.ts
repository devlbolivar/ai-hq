import { expect, it } from 'vitest';
import type { ContentFormat, NetworkId } from '../../src/brand/types';
import {
  exportFileName,
  formatForClipboard,
  formatMarkdown,
  formatPlainText,
  slugifyTitle,
} from '../../src/content/format';
import { createTask } from '../../src/content/task';
import { publishedFields } from '../../src/content/text';
import type { ContentTask, DraftOutput, DraftVersion, TaskStatus } from '../../src/content/types';

const now = '2026-11-29T00:00:00Z';
const base = createTask(
  {
    title: 'El bosque',
    brief: 'Diseñar',
    platform: 'x',
    format: 'post',
    pillar: 'Naturaleza',
    priority: 'med',
    dueDate: null,
    tags: [],
  },
  { id: '9cef38bc-4e56-4c55-a647-62327fb3f70c', now },
);

function task(platform: NetworkId, format: ContentFormat, content: DraftOutput): ContentTask {
  const first: DraftVersion = {
    version: 1,
    content,
    notes: ['[Borrador simulado de Copywriter]', 'Cambios aplicados: Solo interna'],
    agentId: 'copywriter',
    source: 'simulated',
    basedOn: null,
    violations: [],
    createdAt: now,
  };
  const later: DraftVersion = {
    ...first,
    version: 2,
    content: {
      kind: 'text',
      aspectRatio: null,
      text: 'Versión posterior',
      hashtags: [],
    },
  };
  return {
    ...base,
    platform,
    format,
    status: 'approved',
    outputs: [first, later],
    approvedVersion: 1,
  };
}

const text = {
  kind: 'text',
  text: 'Hola #bosque',
  aspectRatio: null,
  hashtags: ['#árbol', '#luz'],
} as const;
const thread = {
  kind: 'thread',
  posts: ['Primera #luz', 'Segunda\nlínea'],
  hashtags: ['#árbol'],
} as const;
const video = {
  kind: 'video',
  title: 'Título del video',
  hook: 'Mira el bosque',
  beats: ['Abre el plano', 'Muestra las ramas'],
  cta: 'Comparte',
  durationSec: 30,
  aspectRatio: '9:16',
  caption: 'Árboles y luz',
  hashtags: ['#bosque'],
} as const;
const carousel = {
  kind: 'carousel',
  slides: [
    { title: 'Árbol', body: 'Raíces' },
    { title: 'Copa', body: 'Ramas' },
  ],
  aspectRatio: '4:5',
  caption: 'Detalles',
  hashtags: ['#bosque'],
} as const;
const videoBody =
  'Hook: Mira el bosque\n\n1. Abre el plano\n2. Muestra las ramas\n\nCTA: Comparte\n\nDuración: 30 s\nRatio: 9:16\n\nCaption: Árboles y luz\n\n#bosque';

const cases: readonly [NetworkId, ContentFormat, DraftOutput, string, string, string][] = [
  ['x', 'post', text, 'Hola #bosque\n\n#árbol #luz', 'X', 'Post'],
  ['x', 'thread', thread, 'Primera #luz\n\n---\n\nSegunda\nlínea\n\n#árbol', 'X', 'Hilo'],
  ['youtube', 'short', video, 'Título del video\n\n' + videoBody, 'YouTube', 'Short'],
  ['instagram', 'reel', video, videoBody, 'Instagram', 'Reel'],
  [
    'instagram',
    'carousel',
    carousel,
    'Slide 1: Árbol\nRaíces\n\nSlide 2: Copa\nRamas\n\nRatio: 4:5\n\nCaption: Detalles\n\n#bosque',
    'Instagram',
    'Carrusel',
  ],
];

it.each(cases)(
  'shares the published fields of the approved version for %s %s',
  (platform, format, content, copy, network, label) => {
    const approved = task(platform, format, content);
    for (const status of ['approved', 'scheduled', 'published'] as const) {
      const input = { ...approved, status };
      expect(formatForClipboard(input)).toEqual({ ok: true, text: copy });
      expect(formatMarkdown(input)).toEqual({
        ok: true,
        text: `# El bosque\n\n- Red: ${network}\n- Formato: ${label}\n- Pilar: Naturaleza\n- Versión: 1\n\n${copy}`,
      });
      expect(formatPlainText(input)).toEqual({
        ok: true,
        text: `El bosque\n\nRed: ${network}\nFormato: ${label}\nPilar: Naturaleza\nVersión: 1\n\n${copy}`,
      });
      for (const { text } of publishedFields(platform, content)) expect(copy).toContain(text);
      expect(copy).not.toContain('Versión posterior');
      expect(copy).not.toContain('Borrador simulado');
    }
  },
);

it('rejects formatting when the state or version is not approved', () => {
  const approved = task('x', 'post', text);
  const statuses: TaskStatus[] = ['idea', 'brief', 'drafting', 'review', 'rejected'];
  for (const input of [
    ...statuses.map((status) => ({ ...approved, status })),
    { ...approved, approvedVersion: null },
    { ...approved, approvedVersion: 3 },
  ]) {
    for (const formatter of [formatForClipboard, formatMarkdown, formatPlainText]) {
      expect(formatter(input)).toMatchObject({ ok: false, rejection: { code: 'not_approved' } });
    }
  }
});

it('uses a normalized and bounded slug in filenames', () => {
  expect(slugifyTitle(' ¡Árbol, café y pingüinos! ')).toBe('arbol-cafe-y-pinguinos');
  expect(slugifyTitle('A---B / C_#2')).toBe('a-b-c-2');
  expect(slugifyTitle('á'.repeat(39) + ' guión')).toBe('a'.repeat(39));
  expect(slugifyTitle('z'.repeat(45))).toBe('z'.repeat(40));
  expect(slugifyTitle('🌳¡¡¡')).toBe('tarea');
  for (const ext of ['md', 'txt'] as const) {
    expect(exportFileName({ ...base, title: ' ¡Árbol! ' }, '2026-11-29', ext)).toBe(
      `ai-hq-x-post-arbol-2026-11-29.${ext}`,
    );
  }
});
