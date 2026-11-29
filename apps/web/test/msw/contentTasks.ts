import { http, HttpResponse } from 'msw';
import {
  applyCommand,
  buildProvisionalDraft,
  busyAgents,
  canDelete,
  canProduce,
  createTask,
  editTask,
  isHandoffRound,
  marketingTeam,
  normalizeTaskInput,
  validateTaskInput,
  type ContentTask,
  type GateResult,
  type TaskCommand,
  type TaskInput,
} from '@ai-hq/domain';
import { server } from './server';

/** A stored row: the domain task (readonly) and its revision, as it travels on the wire. */
interface Row {
  readonly task: ContentTask;
  readonly revision: number;
}

export interface FakeTaskServerOptions {
  /** Generation check of every gated command (default: allowed). */
  gate?: GateResult;
  /** Pillars of the saved brand kit for create/patch. */
  pillars?: readonly string[];
  today?: string;
}

/**
 * In-memory `/api/tasks…` that applies the real domain commands, for component tests (MSW). Same
 * bodies and statuses as contracts/http-api.md; the generator is the provisional one.
 */
export function fakeTaskServer(
  initial: readonly ContentTask[] = [],
  options: FakeTaskServerOptions = {},
) {
  const rows = new Map<string, Row>(initial.map((task) => [task.id, { task, revision: 1 }]));
  const state = {
    gate: options.gate ?? ({ allowed: true } as GateResult),
    pillars: options.pillars ?? ['Producto', 'Comunidad'],
    today: options.today ?? '2026-11-28',
    failNext: false,
  };
  const requests: { method: string; path: string; body: unknown }[] = [];
  let clock = Date.parse('2026-11-28T12:00:00.000Z');
  let ids = 0;
  const now = () => new Date((clock += 1000)).toISOString();
  const newId = () => `srv-${++ids}`;

  const list = () => [...rows.values()];
  const tasks = () => list().map((row) => row.task);
  const save = (task: ContentTask, revision: number): Row => {
    const row: Row = { task, revision };
    rows.set(task.id, row);
    return row;
  };

  const rejected = (rejection: { code: string; message: string; missing?: readonly string[] }) =>
    rejection.code === 'generation_blocked' && !state.gate.allowed
      ? HttpResponse.json(
          {
            error: 'generation_blocked',
            reason: state.gate.reason,
            missing: [...(rejection.missing ?? state.gate.missing)],
            message: rejection.message,
          },
          { status: 409 },
        )
      : HttpResponse.json(
          { error: 'transition_rejected', code: rejection.code, message: rejection.message },
          { status: 409 },
        );

  async function read(request: Request): Promise<Record<string, unknown>> {
    const body = (await request.json()) as Record<string, unknown>;
    requests.push({ method: request.method, path: new URL(request.url).pathname, body });
    return body;
  }

  function guard(id: string, expected: number) {
    const row = rows.get(id);
    if (!row) return { response: HttpResponse.json({ error: 'not_found' }, { status: 404 }) };
    if (row.revision !== expected) {
      return {
        response: HttpResponse.json({ error: 'stale_revision', current: row }, { status: 409 }),
      };
    }
    return { row };
  }

  function toCommand(name: string, body: Record<string, unknown>, task: ContentTask): TaskCommand {
    const gate = state.gate;
    const busy = busyAgents(tasks());
    switch (name) {
      case 'assign':
        return { type: 'assign', agentId: String(body.agentId), gate, busy };
      case 'produce': {
        if (!gate.allowed) return { type: 'produce', gate, draft: null };
        const agent = marketingTeam.find((a) => a.id === task.assigneeId)!;
        const handoff = isHandoffRound(task) ? task.handoffs.at(-1)! : null;
        const draft = buildProvisionalDraft({
          task,
          agent: { id: agent.id, name: agent.name, role: agent.role },
          previous: task.outputs.at(-1)?.content ?? null,
          feedback: task.feedback.filter((f) => f.kind === 'changes_requested').map((f) => f.text),
          handoff: handoff && {
            fromVersion: handoff.fromVersion,
            fromAgentName: marketingTeam.find((a) => a.id === handoff.fromAgentId)?.name ?? '',
            note: handoff.note,
          },
        });
        return { type: 'produce', gate, draft };
      }
      case 'retry':
        return { type: 'retry', gate };
      case 'approve':
        return { type: 'approve', confirmViolations: body.confirmViolations === true };
      case 'request-changes':
        return { type: 'request_changes', feedback: String(body.feedback), gate, busy };
      case 'handoff':
        return {
          type: 'handoff',
          toAgentId: String(body.toAgentId),
          note: String(body.note),
          gate,
          busy,
        };
      case 'reject':
        return { type: 'reject', reason: String(body.reason) };
      case 'schedule':
        return {
          type: 'schedule',
          date: String(body.date),
          time: (body.time as string | null) ?? null,
          today: state.today,
        };
      case 'unschedule':
        return { type: 'unschedule' };
      default:
        return { type: 'publish', url: (body.url as string | null) ?? null };
    }
  }

  const failure = () => {
    if (!state.failNext) return null;
    state.failNext = false;
    return HttpResponse.json({ error: 'write_failed' }, { status: 500 });
  };

  const handlers = [
    http.get('/api/tasks', () => HttpResponse.json({ tasks: list() })),
    http.post('/api/tasks', async ({ request }) => {
      const input = (await read(request)) as unknown as TaskInput;
      const failed = failure();
      if (failed) return failed;
      const issues = validateTaskInput(input, { pillars: state.pillars });
      if (issues.length > 0) {
        return HttpResponse.json({ error: 'invalid_task', issues }, { status: 400 });
      }
      if (rows.size >= 200) {
        return HttpResponse.json(
          { error: 'task_limit', message: 'Has alcanzado el máximo de 200 tareas' },
          { status: 409 },
        );
      }
      const task = createTask(normalizeTaskInput(input), { id: newId(), now: now() });
      return HttpResponse.json(save(task, 1), { status: 201 });
    }),
    http.patch('/api/tasks/:id', async ({ request, params }) => {
      const { expectedRevision, ...patch } = await read(request);
      const failed = failure();
      if (failed) return failed;
      const found = guard(String(params.id), Number(expectedRevision));
      if (found.response) return found.response;
      const { task, revision } = found.row;
      const merged = { ...task, ...patch } as unknown as TaskInput;
      const issues = validateTaskInput(merged, {
        pillars: state.pillars,
        previousPillar: task.pillar,
      });
      if (issues.length > 0) {
        return HttpResponse.json({ error: 'invalid_task', issues }, { status: 400 });
      }
      const normalized = normalizeTaskInput(merged);
      const changes = Object.fromEntries(
        Object.keys(patch).map((key) => [key, normalized[key as keyof typeof normalized]]),
      );
      const result = editTask(task, changes, { now: now() });
      if (!result.ok) return rejected(result.rejection);
      return HttpResponse.json(save(result.task, revision + 1));
    }),
    http.delete('/api/tasks/:id', ({ request, params }) => {
      const expected = Number(new URL(request.url).searchParams.get('expectedRevision'));
      requests.push({ method: 'DELETE', path: new URL(request.url).pathname, body: null });
      const failed = failure();
      if (failed) return failed;
      const found = guard(String(params.id), expected);
      if (found.response) return found.response;
      if (!canDelete(found.row.task)) {
        return HttpResponse.json(
          {
            error: 'transition_rejected',
            code: 'invalid_transition',
            message: 'No se puede borrar una tarea mientras se redacta',
          },
          { status: 409 },
        );
      }
      rows.delete(String(params.id));
      return new HttpResponse(null, { status: 204 });
    }),
    http.post('/api/tasks/:id/:command', async ({ request, params }) => {
      const body = await read(request);
      const failed = failure();
      if (failed) return failed;
      const found = guard(String(params.id), Number(body.expectedRevision));
      if (found.response) return found.response;
      const { task, revision } = found.row;
      const name = String(params.command);
      if (name === 'produce') {
        const cannot = canProduce(task);
        if (cannot) return rejected(cannot);
      }
      const result = applyCommand(task, toCommand(name, body, task), { now: now(), newId });
      if (!result.ok) return rejected(result.rejection);
      return HttpResponse.json(save(result.task, revision + 1));
    }),
  ];

  server.use(...handlers);

  return {
    rows,
    requests,
    tasks,
    setGate(gate: GateResult) {
      state.gate = gate;
    },
    /** The next write answers 500 (spec, "Fallo al guardar"). */
    failNextWrite() {
      state.failNext = true;
    },
    /** Another tab changed the task: bumps its revision. */
    touch(id: string, change: (task: ContentTask) => ContentTask = (t) => t) {
      const row = rows.get(id)!;
      save(change(row.task), row.revision + 1);
    },
  };
}
