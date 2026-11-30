import type { AgentRuntime, ContentTask, Order, Simulation } from '@ai-hq/domain';
import type { TaskPhase } from './store';

/** Simulated time an agent works at its desk before its draft is requested (research R6). */
export const DRAFT_WORK_MS = 3000;
/** Time the agent stays at the whiteboard presenting the draft. */
export const PRESENT_MS = 2500;
/** How long a full whiteboard is retried before the presentation is dropped. */
export const PRESENT_WAIT_MS = 10_000;
/** Interval between retries of a full whiteboard (keeps the order and its notice from spamming). */
export const PRESENT_RETRY_MS = 1000;

/** A cached task with its row revision (same shape as `TaskEnvelope` of `@ai-hq/shared`). */
export interface DirectedTask {
  readonly task: ContentTask;
  readonly revision: number;
}

export interface DirectorInput {
  readonly tasks: readonly DirectedTask[];
  readonly sim: Simulation;
  readonly phases: Readonly<Record<string, TaskPhase>>;
  /** Tasks whose `produce` request is in flight. */
  readonly inFlight: ReadonlySet<string>;
  /** Simulated time of this tick: 0 while paused. */
  readonly elapsedMs: number;
}

export type DirectorAction =
  | { readonly type: 'order'; readonly agentId: string; readonly order: Order }
  | { readonly type: 'produce'; readonly taskId: string; readonly revision: number }
  | { readonly type: 'phase'; readonly taskId: string; readonly phase: TaskPhase | null };

const WORK: Order = { type: 'activity', activity: 'work' };
const REVIEW: Order = { type: 'activity', activity: 'review' };
/** Clears `forced`: the agent goes back to its autonomous behavior. */
const RELEASE: Order = { type: 'idle' };

/** On its way to, or working at, its desk under a forced work order. */
const atWork = (agent: AgentRuntime) => agent.forced && agent.target?.activity === 'work';
const atWhiteboard = (agent: AgentRuntime) => agent.forced && agent.target?.activity === 'review';
/** Free for a new order: autonomous, or forced but finished (a debug order ended idle). */
const available = (agent: AgentRuntime) =>
  !agent.forced || (agent.status === 'idle' && agent.next === null);

function directDrafting(
  { task, revision }: DirectedTask,
  agent: AgentRuntime,
  phase: TaskPhase | undefined,
  input: DirectorInput,
  out: DirectorAction[],
): void {
  const order = (o: Order): void => {
    out.push({ type: 'order', agentId: agent.id, order: o });
  };
  const setPhase = (p: TaskPhase | null): void => {
    out.push({ type: 'phase', taskId: task.id, phase: p });
  };

  if (task.blocked) {
    if (phase?.kind === 'to_desk' || phase?.kind === 'working') {
      if (atWork(agent)) order(RELEASE);
      setPhase(null);
    }
    return;
  }

  if (!atWork(agent)) {
    // A debug order drives the agent: it wins until it ends (spec, "Agente desviado"). Our own
    // presentation does not: changes requested while presenting send it back to work.
    const presentingForUs = phase?.kind === 'presenting' && atWhiteboard(agent);
    if (available(agent) || presentingForUs) order(WORK);
    if (phase?.kind !== 'to_desk') setPhase({ kind: 'to_desk' });
    return;
  }

  if (agent.status !== 'working') {
    if (phase?.kind !== 'to_desk') setPhase({ kind: 'to_desk' });
    return;
  }

  const before = phase?.kind === 'working' ? phase.ms : null;
  const ms = (before ?? 0) + input.elapsedMs;
  if (ms !== before) setPhase({ kind: 'working', ms });
  if (ms >= DRAFT_WORK_MS && !input.inFlight.has(task.id)) {
    out.push({ type: 'produce', taskId: task.id, revision });
  }
}

function directReview(
  task: ContentTask,
  agent: AgentRuntime,
  phase: TaskPhase | undefined,
  draftingAgents: ReadonlySet<string>,
  elapsedMs: number,
  out: DirectorAction[],
): void {
  const order = (o: Order): void => {
    out.push({ type: 'order', agentId: agent.id, order: o });
  };
  const setPhase = (p: TaskPhase | null): void => {
    out.push({ type: 'phase', taskId: task.id, phase: p });
  };

  if (phase?.kind !== 'working' && phase?.kind !== 'presenting') return;
  // The agent already got another task: drafting wins, the presentation is skipped.
  if (draftingAgents.has(agent.id)) return setPhase({ kind: 'done' });

  if (phase.kind === 'working') {
    order(REVIEW);
    return setPhase({ kind: 'presenting', waitedMs: 0, ms: 0 });
  }

  if (atWhiteboard(agent)) {
    if (agent.status !== 'waiting_review' || elapsedMs === 0) return;
    const ms = phase.ms + elapsedMs;
    if (ms < PRESENT_MS) return setPhase({ ...phase, ms });
    order(RELEASE);
    return setPhase({ kind: 'done' });
  }

  // The whiteboard was full (NO_FREE_SPOT): retry now and then, give up after PRESENT_WAIT_MS.
  if (elapsedMs === 0) return;
  const waitedMs = phase.waitedMs + elapsedMs;
  if (waitedMs >= PRESENT_WAIT_MS) {
    if (agent.forced) order(RELEASE);
    return setPhase({ kind: 'done' });
  }
  if (Math.floor(waitedMs / PRESENT_RETRY_MS) > Math.floor(phase.waitedMs / PRESENT_RETRY_MS)) {
    order(REVIEW);
  }
  setPhase({ ...phase, waitedMs });
}

/**
 * Projects the cached tasks onto the office (research R6, ui-contract "Director de tareas"): which
 * orders to send, when to request the draft and the visual phase of each task. Pure: the caller
 * applies the actions.
 */
export function directTasks(input: DirectorInput): DirectorAction[] {
  const out: DirectorAction[] = [];
  const agents = new Map(input.sim.agents.map((a) => [a.id, a]));
  const draftingAgents = new Set(
    input.tasks.flatMap(({ task }) =>
      task.status === 'drafting' && task.assigneeId !== null ? [task.assigneeId] : [],
    ),
  );
  const known = new Set<string>();

  for (const directed of input.tasks) {
    const { task } = directed;
    known.add(task.id);
    const phase = input.phases[task.id];
    const agent = task.assigneeId === null ? undefined : agents.get(task.assigneeId);
    if (task.status === 'drafting') {
      if (agent) directDrafting(directed, agent, phase, input, out);
    } else if (task.status === 'review') {
      if (agent) directReview(task, agent, phase, draftingAgents, input.elapsedMs, out);
    } else if (phase) {
      // Approved, rejected or deleted mid-presentation: the agent must not stay forced there.
      if (phase.kind === 'presenting' && agent && atWhiteboard(agent)) {
        out.push({ type: 'order', agentId: agent.id, order: RELEASE });
      }
      out.push({ type: 'phase', taskId: task.id, phase: null });
    }
  }

  for (const taskId of Object.keys(input.phases)) {
    if (!known.has(taskId)) out.push({ type: 'phase', taskId, phase: null });
  }
  return out;
}
