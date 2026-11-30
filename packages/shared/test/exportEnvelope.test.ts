import {
  BRAND_LIMITS,
  EMPTY_BRAND_KIT,
  LANGUAGES,
  NETWORKS,
  NETWORK_FORMATS,
  createTask,
  taskByteSize,
  TASK_MAX_BYTES,
} from '@ai-hq/domain';
import type { BrandKit } from '@ai-hq/domain';
import { describe, expect, it } from 'vitest';
import {
  aiHqExportSchema,
  EXPORT_FORMAT,
  EXPORT_VERSION,
  IMPORT_MAX_BYTES,
  parseExportFile,
} from '../src/exportEnvelope';

function maximumKit(): BrandKit {
  const sized = (count: number, size: number, prefix: string) =>
    Array.from({ length: count }, (_, index) => (prefix + index).padEnd(size, 'a'));
  const networks = Object.fromEntries(
    NETWORKS.map(({ id, handleMax }) => [
      id,
      {
        active: id === 'instagram',
        handle: '@' + 'a'.repeat(handleMax),
        objective: 'community',
        frequency: BRAND_LIMITS.frequencyMax,
        formats: NETWORK_FORMATS[id],
      },
    ]),
  ) as BrandKit['networks'];
  return {
    niche: 'a'.repeat(BRAND_LIMITS.niche),
    audience: 'a'.repeat(BRAND_LIMITS.audience),
    voice: {
      description: 'a'.repeat(BRAND_LIMITS.voiceDescription),
      doExamples: sized(BRAND_LIMITS.examples, BRAND_LIMITS.example, 'Sí'),
      dontExamples: sized(BRAND_LIMITS.examples, BRAND_LIMITS.example, 'No'),
    },
    pillars: sized(BRAND_LIMITS.pillars, BRAND_LIMITS.pillar, 'Pilar'),
    ctas: sized(BRAND_LIMITS.ctas, BRAND_LIMITS.cta, 'CTA'),
    bannedWords: sized(BRAND_LIMITS.bannedWords, BRAND_LIMITS.bannedWord, 'Prohibida'),
    links: sized(BRAND_LIMITS.links, BRAND_LIMITS.linkUrl, 'https://example.com/').map(
      (url, index) => ({
        url,
        label: String(index).padEnd(BRAND_LIMITS.linkLabel, 'a'),
      }),
    ),
    languages: LANGUAGES.map(({ id }) => id),
    networks,
  };
}

const emptyExport = {
  format: 'ai-hq-export',
  version: 1,
  exportedAt: '2026-11-28T01:02:03.000Z',
  sections: { brandKit: EMPTY_BRAND_KIT },
};

describe('export envelope', () => {
  it.each([
    ['{', 'invalid_json'],
    ['null', 'invalid_format'],
    ['[]', 'invalid_format'],
    [
      JSON.stringify({ ...emptyExport, format: 'other', version: 2, extra: true }),
      'invalid_format',
    ],
    [JSON.stringify({ ...emptyExport, version: 3, extra: true }), 'unknown_version'],
  ])('stops at the first unrecognized layer', (text, code) => {
    expect(parseExportFile(text)).toEqual({
      ok: false,
      issues: [{ code, path: [], message: expect.any(String) }],
    });
  });

  it('aggregates envelope and section issues with absolute brand kit paths', () => {
    const text = JSON.stringify({
      ...emptyExport,
      extra: true,
      exportedAt: '2026-02-30T00:00:00Z',
      sections: {
        agents: [],
        brandKit: { ...EMPTY_BRAND_KIT, links: [{ url: 'ftp://example.com', label: '' }] },
      },
    });
    expect(parseExportFile(text)).toEqual({
      ok: false,
      issues: [
        { code: 'unknown_key', path: ['extra'], message: expect.any(String) },
        { code: 'unknown_key', path: ['sections', 'agents'], message: expect.any(String) },
        { code: 'invalid_date', path: ['exportedAt'], message: expect.any(String) },
        {
          code: 'invalid_url',
          path: ['sections', 'brandKit', 'links', 0, 'url'],
          message: expect.any(String),
        },
      ],
    });
  });

  it('reports a missing brand kit alongside the unknown section', () => {
    expect(parseExportFile(JSON.stringify({ ...emptyExport, sections: { agents: [] } }))).toEqual({
      ok: false,
      issues: [
        { code: 'unknown_key', path: ['sections', 'agents'], message: expect.any(String) },
        { code: 'missing_section', path: ['sections', 'brandKit'], message: expect.any(String) },
      ],
    });
  });

  it.each([{ sections: null }, { sections: [] }, { sections: 'brandKit' }])(
    'reports a missing kit when sections is $sections',
    ({ sections }) => {
      expect(parseExportFile(JSON.stringify({ ...emptyExport, sections }))).toEqual({
        ok: false,
        issues: [
          { code: 'missing_section', path: ['sections', 'brandKit'], message: expect.any(String) },
        ],
      });
    },
  );

  it('normalizes valid imports and requires a strict response envelope', () => {
    const input = {
      ...emptyExport,
      sections: { brandKit: { ...EMPTY_BRAND_KIT, languages: [' es ', ''] } },
    };
    expect(parseExportFile(JSON.stringify(input))).toEqual({
      ok: true,
      export: { ...emptyExport, sections: { brandKit: { ...EMPTY_BRAND_KIT, languages: ['es'] } } },
    });
    expect(aiHqExportSchema.safeParse({ ...emptyExport, extra: true }).success).toBe(false);
    expect(aiHqExportSchema.safeParse({ ...emptyExport, sections: {} }).success).toBe(false);
  });

  it('reports every issue for a malformed list within the byte limit', () => {
    const count = 150_000;
    const text = JSON.stringify({
      ...emptyExport,
      sections: {
        brandKit: { ...EMPTY_BRAND_KIT, pillars: Array.from({ length: count }, () => 0) },
      },
    });
    expect(text.length).toBeLessThan(IMPORT_MAX_BYTES);
    const result = parseExportFile(text);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('Expected an invalid export');
    expect(result.issues).toHaveLength(count);
    expect(result.issues.at(-1)).toMatchObject({
      code: 'invalid_shape',
      path: ['sections', 'brandKit', 'pillars', count - 1],
    });
  });

  it('preserves all fields at the limits including profiles on inactive networks', () => {
    const payload = {
      format: EXPORT_FORMAT,
      version: EXPORT_VERSION,
      exportedAt: emptyExport.exportedAt,
      sections: { brandKit: maximumKit() },
    };
    expect(IMPORT_MAX_BYTES).toBe(33_554_432);
    expect(aiHqExportSchema.parse(payload)).toEqual(payload);
    expect(parseExportFile(JSON.stringify(payload))).toEqual({ ok: true, export: payload });
  });
});

const v2 = <Sections>(sections: Sections) => ({ ...emptyExport, version: 2, sections });
const now = emptyExport.exportedAt;
const taskId = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const brief = createTask(
  {
    title: 'Tarea',
    brief: 'Brief',
    platform: 'x',
    format: 'post',
    pillar: 'Pilar',
    priority: 'med',
    tags: [],
    dueDate: null,
  },
  { id: taskId(1), now },
);
const drafting = {
  ...brief,
  status: 'drafting' as const,
  assigneeId: 'copywriter',
  history: [...brief.history, { from: 'brief' as const, to: 'drafting' as const, at: now }],
};
const output = {
  version: 1,
  agentId: 'copywriter',
  source: 'simulated' as const,
  basedOn: null,
  content: { kind: 'text' as const, text: 'Hola', hashtags: [], aspectRatio: null },
  createdAt: now,
  notes: [],
  violations: [],
};

it.each([
  v2({ brandKit: EMPTY_BRAND_KIT }),
  v2({ contentTasks: [{ task: drafting }] }),
  v2({ brandKit: EMPTY_BRAND_KIT, contentTasks: [] }),
])('accepts v2 sections without changing any task', (file) => {
  expect(aiHqExportSchema.parse(file)).toEqual(file);
  expect(parseExportFile(JSON.stringify(file))).toEqual({ ok: true, export: file });
});

it('rejects content tasks in legacy files even when the brand kit is valid', () => {
  const file = { ...emptyExport, sections: { brandKit: EMPTY_BRAND_KIT, contentTasks: [] } };
  expect(parseExportFile(JSON.stringify(file))).toEqual({
    ok: false,
    issues: [
      { code: 'unknown_key', path: ['sections', 'contentTasks'], message: expect.any(String) },
    ],
  });
});

it.each([
  { contentTasks: {}, path: ['sections', 'contentTasks'] },
  { contentTasks: [null], path: ['sections', 'contentTasks', 0] },
])('reports malformed task sections at $path', ({ contentTasks, path }) => {
  expect(parseExportFile(JSON.stringify(v2({ contentTasks })))).toEqual({
    ok: false,
    issues: [{ code: 'invalid_shape', path, message: expect.any(String) }],
  });
});

it('aggregates missing, unknown and invalid v2 fields with paths', () => {
  expect(parseExportFile(JSON.stringify(v2({ agents: [] })))).toMatchObject({
    ok: false,
    issues: [
      { code: 'unknown_key', path: ['sections', 'agents'] },
      { code: 'missing_section', path: ['sections'] },
    ],
  });
  const file = {
    ...v2({ contentTasks: [{ task: { ...brief, title: 3 }, revision: 1 }] }),
    extra: true,
  };
  expect(parseExportFile(JSON.stringify(file))).toMatchObject({
    ok: false,
    issues: expect.arrayContaining([
      { code: 'unknown_key', path: ['extra'], message: expect.any(String) },
      {
        code: 'unknown_key',
        path: ['sections', 'contentTasks', 0, 'revision'],
        message: expect.any(String),
      },
      {
        code: 'invalid_shape',
        path: ['sections', 'contentTasks', 0, 'task', 'title'],
        message: expect.any(String),
      },
    ]),
  });
});

it('reports duplicate ids, busy agents and unknown agents at their exact paths', () => {
  const badAgents = {
    ...drafting,
    assigneeId: 'unknown',
    outputs: [{ ...output, agentId: 'unknown' }],
    handoffs: [
      { id: 'handoff', at: now, fromVersion: 1, note: '', fromAgentId: 'a', toAgentId: 'b' },
    ],
  };
  const tasks = [drafting, drafting, badAgents].map((task) => ({ task }));
  const result = parseExportFile(JSON.stringify(v2({ contentTasks: tasks })));
  if (result.ok) throw new Error('Expected an invalid export');
  expect(result.issues.map(({ code, path }) => [code, path])).toEqual(
    expect.arrayContaining([
      ['duplicate_id', ['sections', 'contentTasks', 1, 'task', 'id']],
      ['agent_busy', ['sections', 'contentTasks', 1, 'task', 'assigneeId']],
      ...[
        ['assigneeId'],
        ['outputs', 0, 'agentId'],
        ['handoffs', 0, 'fromAgentId'],
        ['handoffs', 0, 'toAgentId'],
      ].map((path) => ['unknown_agent', ['sections', 'contentTasks', 2, 'task', ...path]]),
    ]),
  );
  const tooMany = Array.from({ length: 201 }, (_, i) => ({ task: { ...brief, id: taskId(i) } }));
  expect(parseExportFile(JSON.stringify(v2({ contentTasks: tooMany })))).toMatchObject({
    ok: false,
    issues: [{ code: 'too_many', path: ['sections', 'contentTasks'] }],
  });
});

it('round trips 200 terminal tasks at the byte limit alongside a full kit', () => {
  const rejected = {
    ...drafting,
    status: 'rejected' as const,
    history: [
      ...drafting.history,
      { from: 'drafting' as const, to: 'review' as const, at: now },
      { from: 'review' as const, to: 'rejected' as const, at: now },
    ],
    outputs: Array.from({ length: 7 }, (_, i) => ({
      ...output,
      version: i + 1,
      content: { ...output.content, text: '' },
    })),
  };
  let remaining = TASK_MAX_BYTES - taskByteSize(rejected);
  const outputs = rejected.outputs.map((version) => {
    const emoji = Math.min(6000, Math.floor(remaining / 4));
    remaining -= emoji * 4;
    const ascii = Math.min(6000 - emoji, remaining);
    remaining -= ascii;
    return {
      ...version,
      content: { ...version.content, text: '🚲'.repeat(emoji) + 'a'.repeat(ascii) },
    };
  });
  const task = { ...rejected, outputs };
  expect(taskByteSize(task)).toBe(TASK_MAX_BYTES);
  const file = v2({
    brandKit: maximumKit(),
    contentTasks: Array.from({ length: 200 }, (_, i) => ({ task: { ...task, id: taskId(i) } })),
  });
  const text = JSON.stringify(file);
  const overhead = JSON.stringify(
    v2({
      brandKit: file.sections.brandKit,
      contentTasks: file.sections.contentTasks.map(() => ({ task: null })),
    }),
  );
  const overheadBytes = encodeURIComponent(overhead).replace(/%[0-9A-F]{2}/g, '_').length;
  expect(
    overheadBytes + file.sections.contentTasks.length * (TASK_MAX_BYTES - 'null'.length),
  ).toBeLessThanOrEqual(30_970_000);
  const result = parseExportFile(text);
  if (!result.ok) throw new Error(JSON.stringify(result.issues.slice(0, 5)));
  expect(result.export).toEqual(file);
}, 30_000);
