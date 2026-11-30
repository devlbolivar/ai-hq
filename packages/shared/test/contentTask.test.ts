import { createTask } from '@ai-hq/domain';
import { expect, it } from 'vitest';
import { issueSchema } from '../src/brandKit';
import {
  contentTaskSchema,
  parseStoredTask,
  parseTaskInput,
  publishRequestSchema,
  taskInputShapeSchema,
  taskPatchShapeSchema,
  parseDraftOutput,
  taskEnvelopeSchema,
  deleteTaskQuerySchema,
  taskCommandSchemas,
} from '../src/contentTask';

const input = {
  title: ' Tarea ',
  brief: '',
  platform: 'x',
  format: 'post',
  pillar: '',
  priority: 'med',
  tags: [' etiqueta ', ''],
  dueDate: null,
};
const ctx = { pillars: [] };

it('validates the incoming shape and domain before normalizing', () => {
  expect(taskInputShapeSchema.parse(input)).toEqual(input);
  expect(parseTaskInput(input, ctx)).toMatchObject({
    ok: true,
    input: { title: 'Tarea', tags: ['etiqueta'] },
  });
  expect(parseTaskInput({ ...input, status: 'approved' }, ctx)).toMatchObject({
    ok: false,
    issues: [{ code: 'unknown_key', path: ['status'] }],
  });
  expect(parseTaskInput({ ...input, tags: ['a', '', ' A '] }, ctx)).toMatchObject({
    ok: false,
    issues: [{ code: 'duplicate', path: ['tags', 2] }],
  });
  expect(taskPatchShapeSchema.safeParse({ expectedRevision: 1, title: 'Hola' }).success).toBe(true);
  expect(taskPatchShapeSchema.safeParse({ expectedRevision: 1, status: 'approved' }).success).toBe(
    false,
  );
});

it('validates stored document shape and invariants separately', () => {
  const parsed = parseTaskInput(input, ctx);
  if (!parsed.ok) throw new Error(JSON.stringify(parsed));
  const task = createTask(parsed.input, {
    id: '00000000-0000-4000-8000-000000000001',
    now: '2026-11-28T00:00:00.000Z',
  });
  expect(parseStoredTask(task)).toEqual({ ok: true, task });
  expect(contentTaskSchema.safeParse({ ...task, status: 'drafting' }).success).toBe(true);
  expect(parseStoredTask({ ...task, status: 'drafting' })).toMatchObject({ ok: false });
  expect(parseStoredTask({ ...task, dueDate: 90 })).toMatchObject({
    ok: false,
    issues: [{ code: 'invalid_shape', path: ['dueDate'] }],
  });
  expect(
    parseStoredTask({ ...task, history: [{ ...task.history[0], extra: true }] }),
  ).toMatchObject({ ok: false, issues: [{ code: 'unknown_key', path: ['history', 0, 'extra'] }] });
  expect(taskEnvelopeSchema.safeParse({ task, revision: 0 }).success).toBe(false);
});

it('checks the four draft shapes and validates the format-specific kind', () => {
  const text = { kind: 'text', text: 'Hola', hashtags: [], aspectRatio: null };
  expect(parseDraftOutput('post', text)).toEqual({ ok: true, draft: text });
  expect(parseDraftOutput('thread', text)).toMatchObject({
    ok: false,
    issues: [{ code: 'invalid_kind' }],
  });
  expect(
    parseDraftOutput('thread', { kind: 'thread', posts: ['Uno', 'Dos'], hashtags: [] }).ok,
  ).toBe(true);
  expect(
    parseDraftOutput('reel', {
      kind: 'video',
      title: '',
      hook: 'Hola',
      beats: ['Paso'],
      cta: 'Sigue',
      durationSec: 10,
      aspectRatio: '9:16',
      caption: '',
      hashtags: [],
    }).ok,
  ).toBe(true);
  expect(
    parseDraftOutput('carousel', {
      kind: 'carousel',
      slides: [
        { title: 'Uno', body: 'Texto' },
        { title: 'Dos', body: 'Texto' },
      ],
      aspectRatio: '1:1',
      caption: '',
      hashtags: [],
    }).ok,
  ).toBe(true);
  expect(parseDraftOutput('post', { ...text, extra: true })).toMatchObject({
    ok: false,
    issues: [{ code: 'unknown_key' }],
  });
});

it('requires revisions and strict bodies for every command and delete query', () => {
  const bodies = {
    assign: { agentId: 'copywriter' },
    produce: {},
    retry: {},
    approve: { confirmViolations: true },
    'request-changes': { feedback: 'Hola' },
    handoff: { toAgentId: 'designer', note: '' },
    reject: { reason: '' },
    schedule: { date: '2026-11-29', time: null },
    unschedule: {},
    publish: { url: null },
  };
  for (const name of Object.keys(bodies) as (keyof typeof bodies)[]) {
    const schema = taskCommandSchemas[name];
    const body = bodies[name];
    expect(schema.safeParse({ ...body, expectedRevision: 1 }).success).toBe(true);
    for (const expectedRevision of [undefined, 0, 1.5, '1'])
      expect(schema.safeParse({ ...body, expectedRevision }).success).toBe(false);
    expect(schema.safeParse({ ...body, expectedRevision: 1, extra: true }).success).toBe(false);
  }
  expect(deleteTaskQuerySchema.parse({ expectedRevision: '02' })).toEqual({ expectedRevision: 2 });
  for (const expectedRevision of ['0', '1e3', ' 1', '9007199254740992', ''])
    expect(deleteTaskQuerySchema.safeParse({ expectedRevision }).success).toBe(false);
  for (const code of [
    'duplicate_id',
    'unknown_agent',
    'agent_busy',
    'task_too_large',
    'invalid_note',
    'invalid_priority',
  ])
    expect(issueSchema.safeParse({ path: [], code, message: 'Error' }).success).toBe(true);
});

it.each([
  [null, true],
  ['https://user@example.com./', true],
  ['https://127.1/', false],
  ['ftp://example.com/', false],
  ['https://example.com/ ', false],
] as const)('validates publication URL %j in the wire schemas', (url, accepted) => {
  const task = createTask(
    { ...input, title: 'Tarea', tags: [], platform: 'x', format: 'post', priority: 'med' },
    {
      id: '9cef38bc-4e56-4c55-a647-62327fb3f70c',
      now: '2026-11-29T03:00:00.000Z',
    },
  );
  const body = { url, expectedRevision: 1 };
  expect(publishRequestSchema.safeParse(body).success).toBe(accepted);
  expect(taskCommandSchemas.publish.safeParse(body).success).toBe(accepted);
  expect(
    contentTaskSchema.safeParse({ ...task, published: { at: task.updatedAt, url } }).success,
  ).toBe(accepted);
});
