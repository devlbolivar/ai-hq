import { expect, it } from 'vitest';
import {
  TASK_LIMITS,
  TASK_MAX_BYTES,
  TASK_STATUSES,
  VERSION_RESERVE_BYTES,
} from '../../src/content/catalog';
import {
  createTask,
  editTask,
  isCanonicalTask,
  isPublicationUrl,
  normalizeTaskInput,
  validateStoredTask,
  validateTaskInput,
} from '../../src/content/task';
import { applyCommand } from '../../src/content/stateMachine';
import { taskByteSize } from '../../src/content/text';
import type { ContentTask, DraftVersion, TaskInput } from '../../src/content/types';

const now = '2026-11-29T03:00:00.000Z';
const id = '9cef38bc-4e56-4c55-a647-62327fb3f70c';
const input = {
  title: 'Árboles',
  brief: 'Da ideas',
  platform: 'instagram',
  format: 'post',
  pillar: 'Naturaleza',
  priority: 'med',
  dueDate: null,
  tags: ['Bosque'],
} as const;
const ctx = { pillars: ['Naturaleza'] };
const create = () => createTask(input, { id, now });
const draft: DraftVersion = {
  version: 1,
  agentId: 'copywriter',
  source: 'simulated',
  basedOn: null,
  notes: [],
  content: { kind: 'text', text: 'Árboles', aspectRatio: null, hashtags: [] },
  violations: [
    { rule: 'text_length', field: 'text', actual: 90, limit: 50, message: 'Regla anterior.' },
  ],
  createdAt: now,
};
const review: ContentTask = {
  ...create(),
  status: 'review',
  assigneeId: 'copywriter',
  outputs: [draft],
  history: [
    { from: null, to: 'brief', at: now },
    { from: 'brief', to: 'drafting', at: now },
    { from: 'drafting', to: 'review', at: now },
  ],
};
const approved = {
  ...review,
  status: 'approved',
  approvedVersion: 1,
  history: [...review.history, { from: 'review', to: 'approved', at: now }],
} as const satisfies ContentTask;

it('returns all input issues in UI form order with original tag indexes', () => {
  const invalid: TaskInput = {
    title: ' ',
    brief: 'a'.repeat(2001),
    platform: 'tiktok',
    format: 'post',
    pillar: 'Ausente',
    priority: 'urgente',
    dueDate: '2026-02-30',
    tags: [
      '',
      'Bosque',
      ' bosque ',
      'á'.repeat(31),
      ...Array<string>(8)
        .fill('x')
        .map((x, i) => x + i),
    ],
  };
  expect(validateTaskInput(invalid, ctx).map(({ path, code }) => [path, code])).toEqual([
    [['title'], 'required'],
    [['format'], 'format_not_in_network'],
    [['brief'], 'too_long'],
    [['pillar'], 'unknown_pillar'],
    [['priority'], 'invalid_priority'],
    [['dueDate'], 'invalid_date'],
    [['tags'], 'too_many'],
    [['tags', 2], 'duplicate'],
    [['tags', 3], 'too_long'],
  ]);
  expect(validateTaskInput({ ...input, platform: '__proto__' }, ctx)[0]?.path).toEqual([
    'platform',
  ]);
  expect(validateTaskInput({ ...input, title: '🌳'.repeat(61) }, ctx)[0]?.path).toEqual(['title']);
  expect(
    validateTaskInput({ ...input, pillar: 'a'.repeat(61) }, { pillars: ['a'.repeat(61)] })[0]?.path,
  ).toEqual(['pillar']);
});

it('accepts exact boundaries, a saved pillar, an empty pillar and valid past dates', () => {
  expect(
    validateTaskInput(
      {
        ...input,
        title: 'a'.repeat(120),
        brief: 'a'.repeat(2000),
        pillar: ' a'.concat('a'.repeat(59), ' '),
        dueDate: '2000-02-29',
        tags: Array.from({ length: 10 }, (_, i) => 'a'.repeat(29) + i),
      },
      { pillars: [], previousPillar: 'a'.repeat(60) },
    ),
  ).toEqual([]);
  expect(validateTaskInput({ ...input, pillar: '', brief: '', priority: '' }, ctx)).toEqual([]);
  expect(validateTaskInput({ ...input, pillar: 'naturaleza' }, ctx)[0]?.path).toEqual(['pillar']);
});

it.each([
  '1900-02-29',
  '2026-04-31',
  '2026-00-01',
  '2026-13-01',
  '2026-1-01',
  '2026-11-00',
  '0000-01-01',
])('rejects invalid calendar date %s', (dueDate) => {
  expect(validateTaskInput({ ...input, dueDate }, ctx)[0]?.code).toBe('invalid_date');
});

it('normalizes fields and tags and defaults priority to medium', () => {
  expect(
    normalizeTaskInput(
      Object.freeze({
        ...input,
        title: ' Árboles ',
        brief: ' Da ideas ',
        platform: ' instagram ',
        format: ' post ',
        pillar: ' Naturaleza ',
        priority: ' ',
        dueDate: ' 2026-11-29 ',
        tags: Object.freeze([' ', ' Bosque ']),
      }),
    ),
  ).toEqual({ ...input, dueDate: '2026-11-29' });
  expect(normalizeTaskInput({ ...input, dueDate: null })).toEqual(input);
  expect(normalizeTaskInput({ ...input, priority: ' low ' }).priority).toBe('low');
});

it('initializes the task and its creation history from the supplied id and clock', () => {
  expect(create()).toEqual({
    ...input,
    id,
    createdAt: now,
    updatedAt: now,
    status: 'brief',
    assigneeId: null,
    blocked: null,
    outputs: [],
    approvedVersion: null,
    feedback: [],
    handoffs: [],
    schedule: null,
    published: null,
    history: [{ from: null, to: 'brief', at: now }],
  });
  for (const patch of [{ brief: '' }, { pillar: '' }]) {
    const task = createTask({ ...input, ...patch }, { id, now });
    expect(task.status).toBe('idea');
    expect(task.history).toEqual([{ from: null, to: 'idea', at: now }]);
  }
});

it.each(TASK_STATUSES)('enforces editability in %s', (status) => {
  const task = Object.freeze({ ...create(), status });
  const editable = status === 'idea' || status === 'brief';
  const final = status === 'published' || status === 'rejected';
  for (const patch of [
    { title: 'Nuevo' },
    { platform: 'x' },
    { format: 'reel' },
    { pillar: 'Otro' },
    { brief: 'Otro' },
  ] as const) {
    expect(editTask(task, patch, { now })).toMatchObject(
      editable ? { ok: true, task: patch } : { ok: false, rejection: { code: 'not_editable' } },
    );
  }
  for (const patch of [
    { priority: 'high' },
    { dueDate: '2027-01-01' },
    { tags: ['Otro'] },
  ] as const) {
    expect(editTask(task, patch, { now })).toMatchObject(
      final ? { ok: false, rejection: { code: 'not_editable' } } : { ok: true, task: patch },
    );
  }
});

it('recalculates idea and brief and records only changed statuses', () => {
  const initial = Object.freeze(create());
  const result = editTask(initial, { pillar: '' }, { now: '2026-11-30T00:00:00Z' });
  expect(result).toMatchObject({
    ok: true,
    task: {
      status: 'idea',
      updatedAt: '2026-11-30T00:00:00Z',
      history: [...initial.history, { from: 'brief', to: 'idea', at: '2026-11-30T00:00:00Z' }],
    },
  });
  if (!result.ok) throw new Error(result.rejection.message);
  expect(editTask(result.task, { pillar: 'Naturaleza' }, { now })).toMatchObject({
    ok: true,
    task: {
      status: 'brief',
      history: [...result.task.history, { from: 'idea', to: 'brief', at: now }],
    },
  });
  expect(editTask(initial, { title: 'Nuevo' }, { now })).toMatchObject({
    ok: true,
    task: { history: initial.history },
  });
});

it('accepts byte-exact edits and rejects oversized edits', () => {
  const base = { ...create(), brief: '' };
  const brief = 'a'.repeat(153_600 - taskByteSize(base));
  expect(editTask(base, { brief }, { now }).ok).toBe(true);
  expect(editTask(base, { brief: brief + 'a' }, { now })).toMatchObject({
    ok: false,
    rejection: {
      code: 'task_too_large',
      message: 'La tarea ha alcanzado su tamaño máximo: apruébala o recházala',
    },
  });
});

it('accepts canonical tasks and preserves recorded violations from older rules', () => {
  for (const task of [create(), review, approved]) {
    expect(validateStoredTask(task)).toEqual([]);
    expect(isCanonicalTask(task)).toBe(true);
  }
});

it('preserves historical ratio violations with textual measurements', () => {
  const violation = {
    rule: 'aspect_ratio',
    field: 'aspectRatio',
    actual: '9:16',
    limit: '4:5, 1:1',
    message: 'Proporción fuera de la regla anterior.',
  };
  const withViolation = (actual: string | number) => ({
    ...review,
    outputs: [{ ...draft, violations: [{ ...violation, actual }] }],
  });
  expect(validateStoredTask(withViolation(violation.actual))).toEqual([]);
  expect(validateStoredTask(withViolation(' '))).toEqual([
    expect.objectContaining({ path: ['outputs', 0, 'violations', 0], code: 'invalid_task' }),
  ]);
});

it('requires a valid stored due date even when the date parses after trimming', () => {
  expect(validateStoredTask({ ...review, dueDate: '2026-04-30' })).toEqual([]);
  expect(validateStoredTask({ ...review, dueDate: ' 2026-04-30 ' })).toEqual([
    expect.objectContaining({ path: ['dueDate'], code: 'invalid_task' }),
  ]);
});

const invalidStored: readonly [Partial<ContentTask>, readonly (string | number)[]][] = [
  [{ platform: 'tiktok' }, ['format']],
  [{ brief: '' }, ['status']],
  [{ assigneeId: null }, ['assigneeId']],
  [{ assigneeId: 'other' }, ['assigneeId']],
  [{ blocked: { reason: 'imported', missing: [], at: now } }, ['blocked']],
  [{ outputs: [] }, ['outputs']],
  [{ approvedVersion: 1 }, ['approvedVersion']],
  [{ schedule: { date: '2026-11-29', time: '14:30' } }, ['schedule']],
  [{ published: { at: now, url: null } }, ['published']],
  [
    { feedback: [{ id, version: 2, at: now, kind: 'rejected', text: '' }] },
    ['feedback', 0, 'version'],
  ],
  [
    {
      handoffs: [
        { id, fromVersion: 2, at: now, fromAgentId: 'copywriter', toAgentId: 'designer', note: '' },
      ],
    },
    ['handoffs', 0, 'fromVersion'],
  ],
  [{ history: [] }, ['history']],
  [{ history: [{ from: null, to: 'review', at: now }] }, ['history', 0]],
  [
    {
      history: [
        { from: null, to: 'brief', at: now },
        { from: 'brief', to: 'review', at: now },
      ],
    },
    ['history', 1],
  ],
  [
    {
      history: [
        { from: null, to: 'brief', at: now },
        { from: 'drafting', to: 'review', at: now },
      ],
    },
    ['history', 1],
  ],
  [{ history: [{ from: null, to: 'brief', at: now }] }, ['history']],
  [{ outputs: [{ ...draft, version: 2 }] }, ['outputs', 0, 'version']],
  [{ outputs: [{ ...draft, basedOn: 1 }] }, ['outputs', 0, 'basedOn']],
  [{ outputs: [{ ...draft, basedOn: 0 }] }, ['outputs', 0, 'basedOn']],
  [{ outputs: [{ ...draft, notes: [''] }] }, ['outputs', 0, 'notes', 0]],
  [
    { outputs: [{ ...draft, content: { kind: 'thread', posts: ['Hola'], hashtags: [] } }] },
    ['outputs', 0, 'content', 'kind'],
  ],
  [
    { outputs: [{ ...draft, violations: [{ ...draft.violations[0]!, message: '' }] }] },
    ['outputs', 0, 'violations', 0],
  ],
  [{ tags: [' Bosque '] }, ['tags']],
  [{ title: ' Árboles ' }, ['title']],
  [{ id: 'malformado' }, ['id']],
  [{ createdAt: '2026-02-29T03:00:00.000Z' }, ['createdAt']],
  [{ updatedAt: '2026-11-29T25:00:00Z' }, ['updatedAt']],
  [{ title: 'a'.repeat(153_600) }, []],
];

it.each(invalidStored)('rejects a noncanonical stored task at %j (%j)', (patch, path) => {
  const stored = { ...review, ...patch };
  expect(validateStoredTask(stored).map((issue) => issue.path)).toContainEqual(path);
  expect(isCanonicalTask(stored)).toBe(false);
});

it('requires versions, schedules and publications in the corresponding states', () => {
  expect(
    validateStoredTask({ ...approved, approvedVersion: null }).map(({ path }) => path),
  ).toContainEqual(['approvedVersion']);
  for (const [status, field] of [
    ['scheduled', 'schedule'],
    ['published', 'published'],
  ] as const) {
    expect(
      validateStoredTask({
        ...approved,
        status,
        history: [...approved.history, { from: 'approved', to: status, at: now }],
      }).map(({ path }) => path),
    ).toContainEqual([field]);
  }
  expect(validateStoredTask(null)[0]?.path).toEqual([]);
});

it('reports malformed stored fields without throwing', () => {
  const malformed = {
    ...review,
    title: 42,
    dueDate: {},
    tags: [123],
    status: 'extra',
    outputs: false,
  };
  expect(validateStoredTask(malformed).map(({ path }) => path)).toEqual([
    ['title'],
    ['outputs'],
    ['dueDate'],
    ['status'],
    ['tags'],
  ]);
  const nested = {
    ...review,
    outputs: [null],
    feedback: [null],
    handoffs: [null],
    history: [null],
  };
  expect(validateStoredTask(nested).map(({ path }) => path)).toEqual([
    ['outputs', 0],
    ['feedback', 0],
    ['handoffs', 0],
    ['history', 0],
    ['history'],
  ]);
  expect(
    validateStoredTask({
      ...review,
      outputs: [{ ...draft, agentId: 'extra', violations: null }],
    }).map(({ path }) => path),
  ).toEqual([
    ['outputs', 0],
    ['outputs', 0, 'violations'],
  ]);
});

it('validates feedback and handoff metadata and allows a valid imported block', () => {
  const invalid = {
    ...review,
    feedback: [{ id, version: 1, at: now, kind: 'changes_requested', text: '' }],
    handoffs: [
      {
        id,
        fromVersion: 1,
        at: now,
        fromAgentId: 'copywriter',
        toAgentId: 'copywriter',
        note: ' sin recortar',
      },
    ],
  };
  expect(validateStoredTask(invalid).map(({ path }) => path)).toEqual([
    ['feedback', 0, 'text'],
    ['handoffs', 0, 'note'],
    ['handoffs', 0],
  ]);
  const drafting = {
    ...review,
    status: 'drafting',
    history: [...review.history, { from: 'review', to: 'drafting', at: now }],
    blocked: { reason: 'imported', at: now, missing: [] },
  } as const;
  expect(validateStoredTask(drafting)).toEqual([]);
  expect(
    validateStoredTask({
      ...drafting,
      blocked: { ...drafting.blocked, missing: ['brand.niche'] },
    })[0]?.path,
  ).toEqual(['blocked']);
});

it('accepts saved feedback and handoff decisions and reports invalid metadata at their indexes', () => {
  const feedback = { kind: 'changes_requested', id, at: now, text: 'Otra idea', version: 1 };
  const handoff = {
    id,
    at: now,
    fromAgentId: 'copywriter',
    toAgentId: 'designer',
    fromVersion: 1,
    note: '',
  };
  expect(validateStoredTask({ ...review, feedback: [feedback] })).toEqual([]);
  expect(validateStoredTask({ ...review, handoffs: [handoff] })).toEqual([]);
  expect(
    validateStoredTask({
      ...review,
      feedback: [{ ...feedback, at: null }],
      handoffs: [{ ...handoff, id: '' }],
    }),
  ).toEqual([
    expect.objectContaining({ path: ['feedback', 0], code: 'invalid_task' }),
    expect.objectContaining({ path: ['handoffs', 0], code: 'invalid_task' }),
  ]);
});

it('requires stored video titles to be empty outside YouTube', () => {
  const content = {
    kind: 'video',
    title: 'Solo en YouTube',
    hook: 'Árboles',
    beats: ['Bosque'],
    cta: 'Comenta',
    aspectRatio: '16:9',
    durationSec: 30,
    caption: 'Sombras',
    hashtags: [],
  } as const;
  const task = { ...review, platform: 'x', format: 'video', outputs: [{ ...draft, content }] };
  expect(validateStoredTask(task)[0]?.path).toEqual(['outputs', 0, 'content', 'title']);
});

it('rejects versions before drafting or a drafting task that already reached the version cap', () => {
  const full = Array.from({ length: 20 }, (_, i) => ({ ...draft, version: i + 1 }));
  expect(validateStoredTask({ ...create(), outputs: [draft] })[0]?.path).toEqual(['outputs']);
  const drafting = {
    ...review,
    status: 'drafting',
    outputs: full,
    history: [...review.history, { from: 'review', to: 'drafting', at: now }],
  } as const;
  expect(validateStoredTask(drafting)[0]?.path).toEqual(['outputs']);
  expect(validateStoredTask({ ...drafting, outputs: full.slice(0, 19) })).toEqual([]);
});

it('validates saved schedule times and publication links without reapplying today as a minimum', () => {
  const scheduled = {
    ...approved,
    status: 'scheduled',
    schedule: { date: '2026-11-01', time: null },
    history: [...approved.history, { from: 'approved', to: 'scheduled', at: now }],
  } as const;
  const published = {
    ...approved,
    status: 'published',
    published: { at: now, url: 'https://example.com' },
    history: [...approved.history, { from: 'approved', to: 'published', at: now }],
  } as const;
  expect(validateStoredTask(scheduled)).toEqual([]);
  expect(validateStoredTask(published)).toEqual([]);
  expect(
    validateStoredTask({ ...scheduled, schedule: { ...scheduled.schedule, time: '24:00' } })[0]
      ?.path,
  ).toEqual(['schedule']);
  expect(
    validateStoredTask({
      ...published,
      published: { ...published.published, url: 'ftp://example.com' },
    })[0]?.path,
  ).toEqual(['published']);
});

function padStoredTask(task: ContentTask, bytes: number): ContentTask {
  const [output, ...rest] = task.outputs;
  const [violation] = output!.violations;
  return {
    ...task,
    outputs: [
      {
        ...output!,
        violations: [
          { ...violation!, message: violation!.message + 'a'.repeat(bytes - taskByteSize(task)) },
        ],
      },
      ...rest,
    ],
  };
}

it('reserves the exact worst-case rejection growth for imported review tasks', () => {
  const task: ContentTask = {
    ...review,
    updatedAt: now.replace('.000', ''),
    outputs: Array.from({ length: TASK_LIMITS.versions }, (_, i) => ({ ...draft, version: i + 1 })),
    feedback: [{ id, kind: 'changes_requested', text: 'Otra idea', version: 1, at: now }],
  };
  const reject = { type: 'reject', reason: '\0'.repeat(TASK_LIMITS.note) } as const;
  const context = { now, newId: () => id };
  const rejected = applyCommand(task, reject, context);
  if (!rejected.ok) throw new Error('Expected rejection to fit');
  const edge = TASK_MAX_BYTES - (taskByteSize(rejected.task) - taskByteSize(task));
  const fitting = padStoredTask(task, edge);
  expect(validateStoredTask(fitting, { forImport: true })).toEqual([]);
  const result = applyCommand(fitting, reject, context);
  expect(result.ok && taskByteSize(result.task)).toBe(TASK_MAX_BYTES);
  expect(applyCommand(fitting, { type: 'approve', confirmViolations: true }, context).ok).toBe(
    true,
  );

  expect(validateStoredTask(padStoredTask(task, edge + 1), { forImport: true })).toMatchObject([
    { path: [], code: 'task_too_large' },
  ]);
  expect(validateStoredTask(padStoredTask(task, TASK_MAX_BYTES))).toEqual([]);
});

it('requires the version and block reserve against the unblocked imported draft', () => {
  const drafting: ContentTask = {
    ...review,
    status: 'drafting',
    history: [...review.history, { from: 'review', to: 'drafting', at: now }],
  };
  const edge = TASK_MAX_BYTES - VERSION_RESERVE_BYTES;
  const fitting = padStoredTask(drafting, edge);
  for (const blocked of [null, { reason: 'imported', missing: [], at: now }] as const) {
    expect(
      validateStoredTask(
        { ...fitting, blocked: blocked && { ...blocked, missing: [] } },
        { forImport: true },
      ),
    ).toEqual([]);
  }
  const oversized = padStoredTask(drafting, edge + 1);
  expect(validateStoredTask(oversized, { forImport: true })).toMatchObject([
    { path: [], code: 'task_too_large' },
  ]);
  expect(validateStoredTask(oversized)).toEqual([]);
});

const urlPrefix = 'https://example.com/';

it.each([
  ['http://example.com/', true],
  ['https://example.com/path?q=a#b', true],
  ['ftp://example.com/', false],
  ['/posts/1', false],
  ['https:///example.com/', false],
  ['https://999.1/', false],
  ['https://127.1/', false],
  ['https://010.2.3.4/', false],
  ['https://1.2.3.4/', true],
  ['https://[2001:db8::1]:443/', true],
  [urlPrefix.padEnd(TASK_LIMITS.url, 'a'), true],
  [urlPrefix.padEnd(TASK_LIMITS.url + 1, 'a'), false],
  [' https://example.com/', false],
  ['https://example.com/a b', false],
  ['https://example.com/a\u0085b', false],
  ['https://example.com\\path', false],
  ['https://user:pass@example.com/', true],
  ['https://example.com:65536/', false],
  ['https://example.com./', true],
  ['https://%65xample.com/', true],
] as const)('validates publication link %j as %s', (url, accepted) => {
  expect(isPublicationUrl(url)).toBe(accepted);
});
