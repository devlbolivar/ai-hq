import { expect, it, vi } from 'vitest';
import { TASK_STATUSES, TASK_MAX_BYTES, VERSION_RESERVE_BYTES } from '../../src/content/catalog';
import {
  applyCommand,
  availableMoves,
  canProduce,
  canStartRound,
  isHandoffRound,
  REJECTION_MESSAGES,
} from '../../src/content/stateMachine';
import { createTask, isCanonicalTask } from '../../src/content/task';
import { taskByteSize } from '../../src/content/text';
import type {
  ContentTask,
  DraftVersion,
  GateResult,
  RejectionCode,
  TaskCommand,
  TaskStatus,
} from '../../src/content/types';

const previous = '2026-11-28T00:00:00.000Z';
const now = '2026-11-29T00:00:00.000Z';
const today = '2026-11-29';
const id = '9cef38bc-4e56-4c55-a647-62327fb3f70c';
const eventId = '4c05bc25-f2ed-430a-9871-b64290320b7f';
const ctx = { now, newId: () => eventId };
const draft = {
  content: { kind: 'text', text: 'Un bosque', hashtags: [], aspectRatio: null },
  notes: ['Simulado'],
} as const;
const version: DraftVersion = {
  ...draft,
  version: 1,
  source: 'simulated',
  agentId: 'copywriter',
  basedOn: null,
  violations: [],
  createdAt: previous,
};
const base = createTask(
  {
    title: 'Árboles',
    brief: 'Prepara una idea',
    pillar: 'Naturaleza',
    priority: 'med',
    format: 'post',
    platform: 'x',
    dueDate: null,
    tags: [],
  },
  { id, now: previous },
);
const allowed = { allowed: true } as const;
const denied = {
  allowed: false,
  reason: 'brand_incomplete',
  missing: ['brand.niche'],
} as const satisfies GateResult;
const stillDenied = {
  allowed: false,
  reason: 'network_unavailable',
  missing: ['networks.x.active'],
} as const;

function fixture(status: TaskStatus): ContentTask {
  const drafting: ContentTask = {
    ...base,
    assigneeId: 'copywriter',
    status: 'drafting',
    history: [...base.history, { from: 'brief', to: 'drafting', at: previous }],
  };
  const review: ContentTask = {
    ...drafting,
    status: 'review',
    outputs: [version],
    history: [...drafting.history, { from: 'drafting', to: 'review', at: previous }],
  };
  const approved: ContentTask = {
    ...review,
    status: 'approved',
    approvedVersion: 1,
    history: [...review.history, { from: 'review', to: 'approved', at: previous }],
  };
  switch (status) {
    case 'idea':
      return { ...base, brief: '', status, history: [{ from: null, to: status, at: previous }] };
    case 'brief':
      return base;
    case 'drafting':
      return drafting;
    case 'review':
      return review;
    case 'approved':
      return approved;
    case 'scheduled':
      return {
        ...approved,
        status,
        schedule: { date: today, time: null },
        history: [...approved.history, { from: 'approved', to: status, at: previous }],
      };
    case 'published':
      return {
        ...approved,
        status,
        published: { at: previous, url: null },
        history: [...approved.history, { from: 'approved', to: status, at: previous }],
      };
    case 'rejected':
      return {
        ...review,
        status,
        history: [...review.history, { from: 'review', to: status, at: previous }],
      };
  }
}

const commands = {
  assign: { type: 'assign', agentId: 'copywriter', gate: allowed, busy: {} },
  produce: { type: 'produce', gate: allowed, draft },
  retry: { type: 'retry', gate: allowed },
  approve: { type: 'approve', confirmViolations: false },
  request_changes: {
    type: 'request_changes',
    feedback: ' Hazlo más corto ',
    gate: allowed,
    busy: {},
  },
  handoff: {
    type: 'handoff',
    toAgentId: 'designer',
    note: ' Cuida el tono ',
    gate: allowed,
    busy: {},
  },
  reject: { type: 'reject', reason: ' Demasiado largo ' },
  schedule: { type: 'schedule', date: today, today, time: '23:59' },
  unschedule: { type: 'unschedule' },
  publish: { type: 'publish', url: 'https://example.com/post#publicado' },
} as const satisfies Record<TaskCommand['type'], TaskCommand>;

const startingStatuses: Record<TaskCommand['type'], readonly TaskStatus[]> = {
  assign: ['idea', 'brief'],
  produce: ['drafting'],
  retry: ['drafting'],
  approve: ['review'],
  request_changes: ['review'],
  handoff: ['review'],
  reject: ['review'],
  schedule: ['approved', 'scheduled'],
  unschedule: ['scheduled'],
  publish: ['approved', 'scheduled'],
};

it.each(
  TASK_STATUSES.flatMap((status) =>
    Object.values(commands).map((command) => [status, command.type, command] as const),
  ),
)('handles the %s × %s state and command pair', (status, type, command) => {
  const result = applyCommand(fixture(status), command, ctx);
  if (!startingStatuses[type].includes(status)) {
    expect(result).toMatchObject({ ok: false, rejection: { code: 'invalid_transition' } });
  } else if (status === 'idea') {
    expect(result).toEqual({
      ok: false,
      rejection: {
        code: 'brief_incomplete',
        message: 'Completa el brief y el pilar antes de asignar',
      },
    });
  } else if (type === 'retry') {
    expect(result).toMatchObject({ ok: false, rejection: { code: 'not_blocked' } });
  } else {
    expect(result.ok).toBe(true);
  }
});

function success(task: ContentTask, command: TaskCommand): ContentTask {
  const result = applyCommand(task, command, ctx);
  if (!result.ok) throw new Error(result.rejection.message);
  return result.task;
}

function reject(task: ContentTask, command: TaskCommand, code: RejectionCode) {
  expect(applyCommand(task, command, ctx)).toMatchObject({ ok: false, rejection: { code } });
}

function changed(task: ContentTask, command: TaskCommand, patch: Partial<ContentTask>) {
  const status = patch.status ?? task.status;
  const history =
    status === task.status
      ? task.history
      : [...task.history, { from: task.status, to: status, at: now }];
  const result = success(Object.freeze(task), Object.freeze(command));
  expect(result).toEqual({ ...task, ...patch, history, updatedAt: now });
  expect(isCanonicalTask(result)).toBe(true);
}

it('assigns, produces, and approves with the exact version and audit fields', () => {
  changed(base, commands.assign, { status: 'drafting', assigneeId: 'copywriter', blocked: null });
  const drafting = fixture('drafting');
  changed(drafting, commands.produce, {
    status: 'review',
    outputs: [{ ...version, createdAt: now }],
  });
  const review = fixture('review');
  changed(review, commands.approve, { status: 'approved', approvedVersion: 1 });
  expect(applyCommand(fixture('idea'), commands.approve, ctx)).toEqual({
    ok: false,
    rejection: {
      code: 'invalid_transition',
      message: 'Una tarea solo se aprueba desde En revisión',
    },
  });
});

it('appends a version based on the latest draft and records its violations', () => {
  const drafting = success(fixture('review'), commands.request_changes);
  const content = { ...draft.content, text: 'a'.repeat(281) };
  const rewrite = success(drafting, { ...commands.produce, draft: { ...draft, content } });
  expect(rewrite.outputs).toEqual([
    version,
    {
      ...version,
      content,
      version: 2,
      basedOn: 1,
      createdAt: now,
      violations: [
        expect.objectContaining({ rule: 'text_length', field: 'text', actual: 281, limit: 280 }),
      ],
    },
  ]);
  reject(rewrite, commands.approve, 'violations_unconfirmed');
  changed(
    rewrite,
    { ...commands.approve, confirmViolations: true },
    { status: 'approved', approvedVersion: 2 },
  );
});

it('records feedback, handoff and rejection against the reviewed version', () => {
  const review = fixture('review');
  changed(review, commands.request_changes, {
    status: 'drafting',
    blocked: null,
    feedback: [
      { id: eventId, version: 1, kind: 'changes_requested', text: 'Hazlo más corto', at: now },
    ],
  });
  changed(review, commands.handoff, {
    status: 'drafting',
    assigneeId: 'designer',
    blocked: null,
    handoffs: [
      {
        id: eventId,
        fromVersion: 1,
        fromAgentId: 'copywriter',
        toAgentId: 'designer',
        note: 'Cuida el tono',
        at: now,
      },
    ],
  });
  changed(review, commands.reject, {
    status: 'rejected',
    feedback: [{ id: eventId, version: 1, kind: 'rejected', text: 'Demasiado largo', at: now }],
  });
  expect(success(review, { ...commands.reject, reason: '  ' }).feedback[0]?.text).toBe('');
  const handoff = success(review, { ...commands.handoff, note: '' });
  expect(handoff.handoffs[0]?.note).toBe('');
  expect(isHandoffRound(handoff)).toBe(true);
  expect(isHandoffRound(success(handoff, commands.produce))).toBe(false);
  expect(isHandoffRound({ ...handoff, outputs: [version, { ...version, version: 2 }] })).toBe(
    false,
  );
  expect(isHandoffRound(success(review, commands.request_changes))).toBe(false);
});

it('blocks production without adding a version, refreshes a denied retry and clears an allowed retry', () => {
  const drafting = fixture('drafting');
  const blocked = { reason: denied.reason, missing: denied.missing, at: now };
  changed(drafting, { ...commands.produce, gate: denied, draft: null }, { blocked });
  expect(canProduce(drafting)).toBeNull();
  const task = { ...drafting, blocked: { ...blocked, at: previous } };
  expect(canProduce(task)).toMatchObject({ code: 'blocked' });
  expect(canProduce(base)).toMatchObject({ code: 'invalid_transition' });
  reject(task, commands.produce, 'blocked');
  changed(
    task,
    { ...commands.retry, gate: stillDenied },
    {
      blocked: { reason: stillDenied.reason, missing: stillDenied.missing, at: now },
    },
  );
  changed(task, commands.retry, { blocked: null });
  reject(drafting, { ...commands.produce, draft: null }, 'invalid_draft');
  reject(drafting, { ...commands.produce, draft: { ...draft, notes: [''] } }, 'invalid_draft');
  reject(
    drafting,
    { ...commands.produce, draft: { ...draft, content: { ...draft.content, text: '' } } },
    'invalid_draft',
  );
});

it('updates scheduling without a duplicate transition and clears it on unschedule and publish', () => {
  const approved = fixture('approved');
  const scheduled = fixture('scheduled');
  changed(approved, commands.schedule, {
    status: 'scheduled',
    schedule: { date: today, time: '23:59' },
  });
  changed(scheduled, commands.schedule, { schedule: { date: today, time: '23:59' } });
  changed(scheduled, commands.unschedule, { status: 'approved', schedule: null });
  for (const task of [approved, scheduled]) {
    changed(task, commands.publish, {
      status: 'published',
      schedule: null,
      published: { at: now, url: 'https://example.com/post#publicado' },
    });
    changed(
      task,
      { ...commands.publish, url: null },
      { status: 'published', schedule: null, published: { at: now, url: null } },
    );
  }
  reject(approved, { ...commands.schedule, date: '2026-11-28' }, 'date_in_past');
  reject(approved, { ...commands.schedule, date: '2026-11-31' }, 'invalid_date');
  reject(approved, { ...commands.schedule, time: '24:00' }, 'invalid_date');
  expect(success(approved, { ...commands.schedule, time: null }).schedule?.time).toBeNull();
});

it.each([
  'ftp://example.com',
  'https://',
  'https:///example.com',
  'example.com',
  '',
  'https://a b',
  ' https://example.com/',
  'https://example.com/ ',
  'https://127.1/',
  'https://example.com:65536',
  'https://[xyz]',
  'https://256.1.0.1',
  'https://[::ffff:192.00.2.1]/',
  'https://[::ffff:256.0.2.1]/',
  'https://a.co/' + 'a'.repeat(2040),
])('rejects invalid publication URL %s', (url) => {
  reject(fixture('approved'), { ...commands.publish, url }, 'invalid_url');
});

it.each([
  'http://localhost:8080',
  'https://[::1]:8443/entrada',
  'https://[::ffff:192.0.2.1]/',
  'https://[1:2:3:4:5:6:7:8]/',
  'https://192.0.2.1/',
  'https://ejemplo.cl./',
  'https://a.co/' + 'a'.repeat(2035),
])('accepts valid publication URLs %s', (url) => {
  expect(success(fixture('approved'), { ...commands.publish, url }).published?.url).toBe(url);
});

it('checks catalog membership, same agent, busy agents and brand permission in guard order', () => {
  const review = fixture('review');
  const busy = Object.freeze({ copywriter: 'Otra tarea', designer: 'Otro diseño' });
  reject(base, { ...commands.assign, agentId: 'extra', gate: denied, busy }, 'unknown_agent');
  reject(base, { ...commands.assign, agentId: 'constructor' }, 'unknown_agent');
  reject(review, { ...commands.handoff, toAgentId: 'extra', busy }, 'unknown_agent');
  reject(review, { ...commands.handoff, toAgentId: 'copywriter', busy }, 'same_agent');
  reject(review, { ...commands.handoff, busy }, 'agent_busy');
  expect(applyCommand(base, { ...commands.assign, gate: denied, busy }, ctx)).toEqual({
    ok: false,
    rejection: { code: 'agent_busy', message: 'Copywriter está ocupado con «Otra tarea»' },
  });
  reject(review, { ...commands.request_changes, busy }, 'agent_busy');
  for (const [task, command] of [
    [base, { ...commands.assign, gate: denied }],
    [review, { ...commands.handoff, gate: denied }],
    [review, { ...commands.request_changes, gate: denied }],
  ] as const) {
    expect(applyCommand(task, command, ctx)).toMatchObject({
      ok: false,
      rejection: { code: 'generation_blocked', missing: denied.missing },
    });
  }
  expect(REJECTION_MESSAGES.brief_incomplete).toBe('Completa el brief y el pilar antes de asignar');
});

it('enforces feedback, reason, note and version limits and still permits a final decision', () => {
  const review = fixture('review');
  reject(review, { ...commands.request_changes, feedback: ' ' }, 'feedback_required');
  for (const [key, command] of [
    ['feedback', commands.request_changes],
    ['reason', commands.reject],
    ['note', commands.handoff],
  ] as const) {
    reject(review, { ...command, [key]: 'a'.repeat(1001) }, 'text_too_long');
    expect(applyCommand(review, { ...command, [key]: 'a'.repeat(1000) }, ctx).ok).toBe(true);
  }
  const finalRound = {
    ...review,
    outputs: Array.from({ length: 20 }, (_, i) => ({ ...version, version: i + 1 })),
  };
  reject(finalRound, commands.request_changes, 'version_limit');
  reject(finalRound, commands.handoff, 'version_limit');
  expect(canStartRound(finalRound)?.code).toBe('version_limit');
  expect(success(finalRound, commands.approve).approvedVersion).toBe(20);
  expect(success(finalRound, commands.reject).feedback[0]?.version).toBe(20);
  expect(canStartRound(review)).toBeNull();
});

const writingCommands: readonly [TaskStatus, TaskCommand, number][] = [
  ['brief', commands.assign, VERSION_RESERVE_BYTES],
  ['drafting', commands.produce, 0],
  ['drafting', { ...commands.produce, gate: denied, draft: null }, 0],
  ['drafting', commands.retry, 0],
  ['drafting', { ...commands.retry, gate: denied }, 0],
  ['review', commands.approve, 0],
  ['review', commands.request_changes, VERSION_RESERVE_BYTES],
  ['review', commands.handoff, VERSION_RESERVE_BYTES],
  ['review', commands.reject, 0],
  ['approved', commands.schedule, 0],
  ['scheduled', commands.schedule, 0],
  ['scheduled', commands.unschedule, 0],
  ['scheduled', commands.publish, 0],
];

it.each(writingCommands)(
  'checks exact resulting bytes for %s and %j, with reserve %i',
  (status, command, reserve) => {
    const input = fixture(status);
    const task =
      command.type === 'retry'
        ? {
            ...input,
            blocked: { reason: 'imported', at: previous, missing: [] } as const,
          }
        : input;
    const tagged = { ...task, tags: [''] };
    const room = TASK_MAX_BYTES - reserve - taskByteSize(success(tagged, command));
    const atLimit = { ...tagged, tags: ['a'.repeat(room)] };
    expect(taskByteSize(success(atLimit, command)) + reserve).toBe(TASK_MAX_BYTES);
    const oversized = { ...atLimit, tags: ['a'.repeat(room + 1)] };
    reject(oversized, command, 'task_too_large');
    if ('gate' in command && reserve) {
      reject(oversized, { ...command, gate: denied }, 'task_too_large');
    }
  },
);

it('returns the moves available for each status and preflights round size', () => {
  expect(TASK_STATUSES.map((status) => availableMoves(fixture(status)))).toEqual([
    ['brief'],
    ['idea', 'drafting'],
    [],
    ['approved', 'drafting', 'rejected'],
    ['scheduled', 'published'],
    ['approved', 'published'],
    [],
    [],
  ]);
  const review = fixture('review');
  expect(
    canStartRound({ ...review, tags: ['a'.repeat(TASK_MAX_BYTES - VERSION_RESERVE_BYTES)] })?.code,
  ).toBe('task_too_large');
});

it('does not mutate commands, task collections, or the injected context', () => {
  const review = fixture('review');
  const task = Object.freeze({
    ...review,
    history: Object.freeze(review.history),
    outputs: Object.freeze(review.outputs),
    handoffs: Object.freeze([]),
  });
  const newId = vi.fn(() => eventId);
  const command = Object.freeze({ ...commands.handoff, busy: Object.freeze({}) });
  const snapshot = JSON.stringify({ task, command });
  const result = applyCommand(task, command, Object.freeze({ now, newId }));
  expect(result.ok).toBe(true);
  expect(newId).toHaveBeenCalledTimes(1);
  expect(JSON.stringify({ task, command })).toBe(snapshot);
});

it('validates platform-dependent draft fields before recording a version', () => {
  const drafting = { ...fixture('drafting'), format: 'video' } as const;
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
  const command = { ...commands.produce, draft: { content, notes: [] } };
  reject(drafting, command, 'invalid_draft');
  expect(success({ ...drafting, platform: 'youtube' }, command).outputs[0]?.content).toEqual(
    content,
  );
});

it('rejects an invalid IPv4 group embedded inside an IPv6 publication URL', () => {
  reject(
    fixture('approved'),
    { ...commands.publish, url: 'https://[::ffff:1111.0.0.1]/' },
    'invalid_url',
  );
  reject(fixture('approved'), { ...commands.publish, url: 'https://[1::2::3]/' }, 'invalid_url');
});

it('reports a past schedule date before an invalid time of day', () => {
  reject(
    fixture('approved'),
    { ...commands.schedule, date: '2026-11-28', time: '24:00' },
    'date_in_past',
  );
});
