import {
  TASK_LIMITS,
  applyCommand,
  busyAgents,
  canDelete,
  canProduce,
  createTask,
  editTask,
  isHandoffRound,
  marketingTeam,
} from '@ai-hq/domain';
import type { ContentTask, DraftRequest, Rejection, TaskCommand } from '@ai-hq/domain';
import {
  parseDraftOutput,
  parseTaskInput,
  provisionalDraftShapeSchema,
  shapeIssues,
  taskInputShapeSchema,
} from '@ai-hq/shared';
import type { Issue, TaskPatch } from '@ai-hq/shared';
import type { BrandKitRepository } from '../brandKit/repository';
import { localDate } from '../date';
import { createWriteQueue } from '../db/client';
import type { WriteQueue } from '../db/client';
import { generationGate } from '../generation/gate';
import type { DraftGenerator } from './generator';
import type { ContentTaskRepository, TaskRecord } from './repository';

export type ContentCommand = {
  [Type in TaskCommand['type']]: Omit<
    Extract<TaskCommand, { type: Type }>,
    'busy' | 'gate' | 'today' | 'draft'
  >;
}[TaskCommand['type']];

interface ContentOptions {
  repository: ContentTaskRepository;
  brandKit: Pick<BrandKitRepository, 'read'>;
  generator: DraftGenerator;
  clock: () => Date;
  newId: () => string;
  queue?: WriteQueue;
}

function response<Status extends number, Body>(status: Status, body: Body) {
  return { status, body };
}
const missing = () => response(404, { error: 'not_found' as const });
const invalidTask = (issues: Issue[]) => response(400, { error: 'invalid_task' as const, issues });
const invalidTasks = (issues: Issue[]) =>
  response(409, { error: 'invalid_tasks' as const, issues });
const stale = (current: TaskRecord) => response(409, { error: 'stale_revision' as const, current });
const rejected = ({ code, message }: Rejection) =>
  response(409, { error: 'transition_rejected' as const, code, message });
const generationFailed = () => response(500, { error: 'generation_failed' as const });

const gatedCommands = new Set<ContentCommand['type']>([
  'assign',
  'produce',
  'retry',
  'request_changes',
  'handoff',
]);

function buildRequest(task: ContentTask): DraftRequest {
  const { title, brief, pillar, platform, format, assigneeId, outputs, feedback, handoffs } = task;
  const agent = marketingTeam.find(({ id }) => id === assigneeId);
  if (!agent) throw new Error('Missing assigned agent for drafting task');
  const round = isHandoffRound(task)
    ? handoffs.find(({ fromVersion }) => fromVersion === outputs.length)
    : undefined;
  const previousAgent = round && marketingTeam.find(({ id }) => id === round.fromAgentId);
  return {
    task: { title, brief, pillar, platform, format },
    agent: { id: agent.id, name: agent.name, role: agent.role },
    previous: outputs.at(-1)?.content ?? null,
    feedback: feedback.filter(({ kind }) => kind === 'changes_requested').map(({ text }) => text),
    handoff:
      round && previousAgent
        ? { fromVersion: round.fromVersion, fromAgentName: previousAgent.name, note: round.note }
        : null,
  };
}

export function createContentService({
  repository,
  brandKit,
  generator,
  clock,
  newId,
  queue = createWriteQueue(),
}: ContentOptions) {
  const gate = generationGate(brandKit);

  async function pillars() {
    const state = await brandKit.read();
    return state.state === 'stored' ? state.brandKit.pillars : [];
  }

  async function readCurrent(id: string) {
    const row = await repository.get(id);
    if (row.state === 'missing') return { failure: missing() };
    if (row.state === 'invalid') return { failure: invalidTasks(row.issues) };
    return { current: { task: row.task, revision: row.revision } };
  }

  async function load(id: string, revision: number) {
    const { current, failure } = await readCurrent(id);
    if (failure) return { failure };
    return current.revision === revision ? { task: current.task } : { failure: stale(current) };
  }

  async function onStale(id: string) {
    const { failure, current } = await readCurrent(id);
    return failure ?? stale(current);
  }

  async function save(task: ContentTask, revision: number) {
    const updated = await repository.update(task, revision);
    return updated.state === 'stale'
      ? onStale(task.id)
      : response(200, { task: updated.task, revision: updated.revision });
  }

  return {
    list: () =>
      queue(async () => {
        const result = await repository.list();
        return result.state === 'invalid'
          ? invalidTasks(result.issues)
          : response(200, { tasks: result.tasks });
      }),

    async create(raw: unknown) {
      const shape = taskInputShapeSchema.safeParse(raw);
      if (!shape.success) return invalidTask(shapeIssues(shape.error));
      return queue(async () => {
        const parsed = parseTaskInput(shape.data, { pillars: await pillars() });
        if (!parsed.ok) return invalidTask(parsed.issues);
        if ((await repository.count()) >= TASK_LIMITS.tasks)
          return response(409, {
            error: 'task_limit' as const,
            message: 'El tablero admite hasta 200 tareas.',
          });
        const task = createTask(parsed.input, { id: newId(), now: clock().toISOString() });
        return response(201, await repository.insert(task));
      });
    },

    patch: (id: string, { expectedRevision, ...patch }: TaskPatch) =>
      queue(async () => {
        const current = await load(id, expectedRevision);
        if (current.failure) return current.failure;
        const { task } = current;
        const editable = Object.keys(taskInputShapeSchema.shape) as (keyof typeof patch)[];
        const input = Object.fromEntries(
          editable.map((key) => [key, patch[key] === undefined ? task[key] : patch[key]]),
        );
        const parsed = parseTaskInput(input, {
          pillars: await pillars(),
          previousPillar: task.pillar,
        });
        if (!parsed.ok) return invalidTask(parsed.issues);
        const normalizedPatch = Object.fromEntries(
          editable.filter((key) => patch[key] !== undefined).map((key) => [key, parsed.input[key]]),
        );
        const edited = editTask(task, normalizedPatch, { now: clock().toISOString() });
        return edited.ok ? save(edited.task, expectedRevision) : rejected(edited.rejection);
      }),

    remove: (id: string, expectedRevision: number) =>
      queue(async () => {
        const current = await load(id, expectedRevision);
        if (current.failure) return current.failure;
        if (!canDelete(current.task)) {
          return rejected({
            code: 'invalid_transition',
            message: 'No se puede borrar una tarea en Redactando.',
          });
        }
        return (await repository.remove(id, expectedRevision)) === 'stale'
          ? onStale(id)
          : response(204, null);
      }),

    command: (id: string, expectedRevision: number, command: ContentCommand) =>
      queue(async () => {
        const current = await load(id, expectedRevision);
        if (current.failure) return current.failure;
        const { task } = current;
        const list = await repository.list();
        if (list.state === 'invalid') return invalidTasks(list.issues);
        const busy = busyAgents(list.tasks.map((entry) => entry.task));
        const generation = gatedCommands.has(command.type)
          ? await gate.check(task.platform)
          : ({ allowed: true } as const);
        const date = clock();
        let prepared: TaskCommand;
        switch (command.type) {
          case 'assign':
          case 'request_changes':
          case 'handoff':
            prepared = { ...command, gate: generation, busy };
            break;
          case 'retry':
            prepared = { ...command, gate: generation };
            break;
          case 'schedule':
            prepared = { ...command, today: localDate(date) };
            break;
          case 'produce': {
            const refusal = canProduce(task);
            if (refusal) return rejected(refusal);
            if (!generation.allowed) {
              prepared = { ...command, gate: generation, draft: null };
              break;
            }
            try {
              const shape = provisionalDraftShapeSchema.safeParse(
                await generator.generate(buildRequest(task)),
              );
              if (!shape.success) return generationFailed();
              const content = parseDraftOutput(task.format, shape.data.content);
              if (!content.ok) return generationFailed();
              prepared = {
                ...command,
                gate: generation,
                draft: { content: content.draft, notes: shape.data.notes },
              };
            } catch {
              return generationFailed();
            }
            break;
          }
          default:
            prepared = command;
        }
        const result = applyCommand(task, prepared, { now: date.toISOString(), newId });
        if (result.ok) return save(result.task, expectedRevision);
        const { code, message } = result.rejection;
        if (code === 'invalid_draft') return generationFailed();
        if (code === 'generation_blocked' && !generation.allowed) {
          return response(409, {
            error: 'generation_blocked' as const,
            reason: generation.reason,
            missing: generation.missing,
            message,
          });
        }
        return rejected(result.rejection);
      }),
  };
}
