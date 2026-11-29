import {
  applyCommand,
  buildProvisionalDraft,
  createTask,
  marketingTeam,
  type ContentTask,
  type NormalizedTaskInput,
  type TaskCommand,
  type TaskStatus,
} from '@ai-hq/domain';

/** Fixed clock for fixtures: every step one minute later. */
export const FIXTURE_START = '2026-11-28T10:00:00.000Z';

const allowed = { allowed: true } as const;

let ids = 0;
const newId = () => `id-${++ids}`;

function at(step: number): string {
  return new Date(Date.parse(FIXTURE_START) + step * 60_000).toISOString();
}

function run(task: ContentTask, command: TaskCommand, step: number): ContentTask {
  const result = applyCommand(task, command, { now: at(step), newId });
  if (!result.ok) throw new Error(`fixture ${command.type}: ${result.rejection.code}`);
  return result.task;
}

function produce(task: ContentTask, step: number): ContentTask {
  const agent = marketingTeam.find((a) => a.id === task.assigneeId);
  if (!agent) throw new Error('fixture: task without assignee');
  const draft = buildProvisionalDraft({
    task,
    agent: { id: agent.id, name: agent.name, role: agent.role },
    previous: task.outputs.at(-1)?.content ?? null,
    feedback: task.feedback.filter((f) => f.kind === 'changes_requested').map((f) => f.text),
    handoff: null,
  });
  return run(task, { type: 'produce', gate: allowed, draft }, step);
}

export interface TaskFixtureOptions extends Partial<NormalizedTaskInput> {
  readonly id?: string;
  readonly agentId?: string;
  readonly createdAt?: string;
}

/**
 * A real task in `status`, built through the domain commands (so every invariant holds):
 * create → assign → produce → approve → schedule / publish, or reject.
 */
export function makeTask(status: TaskStatus, options: TaskFixtureOptions = {}): ContentTask {
  const { id = newId(), agentId = 'scriptwriter', createdAt = at(0), ...fields } = options;
  const input: NormalizedTaskInput = {
    title: 'Reel de lanzamiento',
    brief: status === 'idea' ? '' : 'Presentar la colección de otoño',
    platform: 'instagram',
    format: 'reel',
    pillar: status === 'idea' ? '' : 'Producto',
    priority: 'med',
    dueDate: null,
    tags: [],
    ...fields,
  };
  let task = createTask(input, { id, now: createdAt });
  if (status === 'idea' || status === 'brief') return task;
  task = run(task, { type: 'assign', agentId, gate: allowed, busy: {} }, 1);
  if (status === 'drafting') return task;
  task = produce(task, 2);
  if (status === 'review') return task;
  if (status === 'rejected') return run(task, { type: 'reject', reason: '' }, 3);
  task = run(task, { type: 'approve', confirmViolations: true }, 3);
  if (status === 'approved') return task;
  if (status === 'scheduled') {
    return run(
      task,
      { type: 'schedule', date: '2026-12-01', time: '09:30', today: '2026-11-28' },
      4,
    );
  }
  return run(task, { type: 'publish', url: 'https://example.com/p/1' }, 4);
}

/** A drafting task whose generation check failed right before producing (FR-018). */
export function blockedTask(options: TaskFixtureOptions = {}): ContentTask {
  const task = makeTask('drafting', options);
  return run(
    task,
    {
      type: 'produce',
      gate: { allowed: false, reason: 'network_unavailable', missing: ['Instagram'] },
      draft: null,
    },
    2,
  );
}
