import { describe, expect, it } from 'vitest';
import {
  advanceFrame,
  applyOrder,
  createSimulation,
  createSimWorld,
  marketingLayout,
  marketingTeam,
  type AgentRuntime,
  type ContentTask,
  type Simulation,
} from '@ai-hq/domain';
import {
  DRAFT_WORK_MS,
  PRESENT_MS,
  PRESENT_RETRY_MS,
  PRESENT_WAIT_MS,
  directTasks,
  type DirectorAction,
  type DirectorInput,
} from '../../src/state/taskDirector';
import type { TaskPhase } from '../../src/state/store';
import { blockedTask, makeTask } from '../fixtures/contentTasks';

const world = createSimWorld(marketingLayout, marketingTeam);
const AGENT = 'scriptwriter';

const WORK = { type: 'order', agentId: AGENT, order: { type: 'activity', activity: 'work' } };
const REVIEW = { type: 'order', agentId: AGENT, order: { type: 'activity', activity: 'review' } };
const RELEASE = { type: 'order', agentId: AGENT, order: { type: 'idle' } };

function withAgent(sim: Simulation, patch: Partial<AgentRuntime>): Simulation {
  return { ...sim, agents: sim.agents.map((a) => (a.id === AGENT ? { ...a, ...patch } : a)) };
}

const baseSim = createSimulation(world, 3);
const desk = { activity: 'work' as const, tile: { x: 0, y: 0 }, usePoint: null, facing: null };
const board = { activity: 'review' as const, tile: { x: 0, y: 0 }, usePoint: null, facing: null };
const idle = withAgent(baseSim, { status: 'idle', forced: false, target: null, next: null });
const walkingToDesk = withAgent(baseSim, { status: 'walking', forced: true, target: desk });
const workingAtDesk = withAgent(baseSim, { status: 'working', forced: true, target: desk });
const walkingToBoard = withAgent(baseSim, { status: 'walking', forced: true, target: board });
const atBoard = withAgent(baseSim, { status: 'waiting_review', forced: true, target: board });

function input(
  tasks: readonly ContentTask[],
  sim: Simulation,
  phases: Record<string, TaskPhase> = {},
  extra: Partial<DirectorInput> = {},
): DirectorInput {
  return {
    tasks: tasks.map((task) => ({ task, revision: 4 })),
    sim,
    phases,
    inFlight: new Set(),
    elapsedMs: 16,
    ...extra,
  };
}

const drafting = makeTask('drafting', { id: 'd1' });
const review = makeTask('review', { id: 'd1' });

describe('directTasks — drafting (research R6, FR-013)', () => {
  it('sends an idle agent to its desk with a forced work order and marks it "to_desk"', () => {
    expect(directTasks(input([drafting], idle))).toEqual([
      WORK,
      { type: 'phase', taskId: 'd1', phase: { kind: 'to_desk' } },
    ]);
  });

  it('does not repeat the order while the agent walks to its desk', () => {
    expect(directTasks(input([drafting], walkingToDesk, { d1: { kind: 'to_desk' } }))).toEqual([]);
  });

  it('counts simulated working time at the desk and produces after DRAFT_WORK_MS', () => {
    expect(directTasks(input([drafting], workingAtDesk, { d1: { kind: 'to_desk' } }))).toEqual([
      { type: 'phase', taskId: 'd1', phase: { kind: 'working', ms: 16 } },
    ]);
    const almost = { d1: { kind: 'working', ms: DRAFT_WORK_MS - 16 } } as const;
    expect(directTasks(input([drafting], workingAtDesk, almost))).toEqual([
      { type: 'phase', taskId: 'd1', phase: { kind: 'working', ms: DRAFT_WORK_MS } },
      { type: 'produce', taskId: 'd1', revision: 4 },
    ]);
  });

  it('never produces twice while a produce is in flight', () => {
    const phases = { d1: { kind: 'working', ms: DRAFT_WORK_MS + 500 } } as const;
    const actions = directTasks(
      input([drafting], workingAtDesk, phases, { inFlight: new Set(['d1']) }),
    );
    expect(actions.some((a) => a.type === 'produce')).toBe(false);
  });

  it('makes no progress while paused (elapsedMs = 0)', () => {
    const phases = { d1: { kind: 'working', ms: 100 } } as const;
    expect(directTasks(input([drafting], workingAtDesk, phases, { elapsedMs: 0 }))).toEqual([]);
  });

  it('waits while a debug order drives the agent, then re-issues work once it is idle', () => {
    const debug = withAgent(baseSim, {
      status: 'walking',
      forced: true,
      target: { activity: null, tile: { x: 1, y: 1 }, usePoint: null, facing: null },
    });
    expect(directTasks(input([drafting], debug, { d1: { kind: 'to_desk' } }))).toEqual([]);
    const arrived = withAgent(baseSim, { status: 'idle', forced: true, target: null, next: null });
    expect(directTasks(input([drafting], arrived, { d1: { kind: 'to_desk' } }))).toEqual([WORK]);
  });

  it('adopts an agent already working at its desk on its own (autonomy)', () => {
    const autonomous = withAgent(baseSim, { status: 'working', forced: false, target: desk });
    expect(directTasks(input([drafting], autonomous))).toEqual([
      WORK,
      { type: 'phase', taskId: 'd1', phase: { kind: 'to_desk' } },
    ]);
  });

  it('rebuilds from the saved tasks after a reload (no phases yet)', () => {
    expect(directTasks(input([drafting], workingAtDesk))).toEqual([
      { type: 'phase', taskId: 'd1', phase: { kind: 'working', ms: 16 } },
    ]);
  });
});

describe('directTasks — blocked (FR-018)', () => {
  const blocked = blockedTask({ id: 'd1' });

  it('gives no work order to a blocked task', () => {
    expect(directTasks(input([blocked], idle))).toEqual([]);
  });

  it('releases the agent once when the task becomes blocked and drops the phase', () => {
    expect(
      directTasks(input([blocked], workingAtDesk, { d1: { kind: 'working', ms: 2000 } })),
    ).toEqual([RELEASE, { type: 'phase', taskId: 'd1', phase: null }]);
    expect(directTasks(input([blocked], idle))).toEqual([]);
  });
});

describe('directTasks — presenting at the whiteboard (FR-013)', () => {
  it('starts the presentation when the cached task moved from drafting to review while working', () => {
    expect(
      directTasks(input([review], workingAtDesk, { d1: { kind: 'working', ms: 3100 } })),
    ).toEqual([
      REVIEW,
      { type: 'phase', taskId: 'd1', phase: { kind: 'presenting', waitedMs: 0, ms: 0 } },
    ]);
  });

  it('does not present a task that reached review without a working phase (other tab)', () => {
    expect(directTasks(input([review], workingAtDesk))).toEqual([]);
  });

  it('presents for PRESENT_MS at the whiteboard and then releases the agent', () => {
    const presenting = { d1: { kind: 'presenting', waitedMs: 0, ms: PRESENT_MS - 16 } } as const;
    expect(directTasks(input([review], atBoard, presenting))).toEqual([
      RELEASE,
      { type: 'phase', taskId: 'd1', phase: { kind: 'done' } },
    ]);
    const early = { d1: { kind: 'presenting', waitedMs: 0, ms: 0 } } as const;
    expect(directTasks(input([review], atBoard, early))).toEqual([
      { type: 'phase', taskId: 'd1', phase: { kind: 'presenting', waitedMs: 0, ms: 16 } },
    ]);
  });

  it('waits without counting while the agent walks to the whiteboard', () => {
    const presenting = { d1: { kind: 'presenting', waitedMs: 0, ms: 0 } } as const;
    expect(directTasks(input([review], walkingToBoard, presenting))).toEqual([]);
  });

  it('retries a full whiteboard every PRESENT_RETRY_MS and gives up after PRESENT_WAIT_MS', () => {
    const notThere = workingAtDesk; // the review order failed with NO_FREE_SPOT
    const justBefore = {
      d1: { kind: 'presenting', waitedMs: PRESENT_RETRY_MS - 8, ms: 0 },
    } as const;
    expect(directTasks(input([review], notThere, justBefore))).toEqual([
      REVIEW,
      {
        type: 'phase',
        taskId: 'd1',
        phase: { kind: 'presenting', waitedMs: PRESENT_RETRY_MS + 8, ms: 0 },
      },
    ]);
    const nearEnd = { d1: { kind: 'presenting', waitedMs: PRESENT_WAIT_MS - 8, ms: 0 } } as const;
    expect(directTasks(input([review], notThere, nearEnd))).toEqual([
      RELEASE,
      { type: 'phase', taskId: 'd1', phase: { kind: 'done' } },
    ]);
  });

  it('drops the presentation without releasing when the agent already drafts another task', () => {
    const other = makeTask('drafting', { id: 'd2' });
    const presenting = { d1: { kind: 'presenting', waitedMs: 0, ms: 10 } } as const;
    const actions = directTasks(input([review, other], walkingToDesk, presenting));
    expect(actions).toContainEqual({ type: 'phase', taskId: 'd1', phase: { kind: 'done' } });
    expect(actions).not.toContainEqual(RELEASE);
  });

  it('does nothing more once the presentation is done', () => {
    expect(directTasks(input([review], idle, { d1: { kind: 'done' } }))).toEqual([]);
  });
});

describe('directTasks — cleanup', () => {
  it('drops the phase of a task that left drafting/review or no longer exists', () => {
    const approved = makeTask('approved', { id: 'd1' });
    expect(directTasks(input([approved], idle, { d1: { kind: 'done' } }))).toEqual([
      { type: 'phase', taskId: 'd1', phase: null },
    ]);
    expect(directTasks(input([], idle, { gone: { kind: 'to_desk' } }))).toEqual([
      { type: 'phase', taskId: 'gone', phase: null },
    ]);
  });

  it('ignores tasks of agents that are not in the simulation', () => {
    const stranger = { ...drafting, assigneeId: 'nobody' };
    expect(directTasks(input([stranger], idle))).toEqual([]);
  });
});

describe('directTasks against the real simulation (FR-013, FR-016, FR-018)', () => {
  /** Plays the hook: applies orders and phases, records produces, advances the clock. */
  function play(
    tasks: ContentTask[],
    frames: number,
    start: { sim: Simulation; phases: Record<string, TaskPhase> } = {
      sim: createSimulation(world, 5),
      phases: {},
    },
  ) {
    let { sim, phases } = start;
    let acc = 0;
    const produced: string[] = [];
    const inFlight = new Set<string>();
    for (let i = 0; i < frames; i++) {
      const actions: DirectorAction[] = directTasks({
        tasks: tasks.map((task) => ({ task, revision: 1 })),
        sim,
        phases,
        inFlight,
        elapsedMs: 16,
      });
      for (const action of actions) {
        if (action.type === 'order') sim = applyOrder(sim, world, action.agentId, action.order).sim;
        else if (action.type === 'produce') {
          produced.push(action.taskId);
          inFlight.add(action.taskId);
        } else {
          const rest = Object.fromEntries(
            Object.entries(phases).filter(([id]) => id !== action.taskId),
          );
          phases = action.phase ? { ...rest, [action.taskId]: action.phase } : rest;
        }
      }
      ({ sim, accumulatorMs: acc } = advanceFrame(sim, world, acc, 16));
    }
    return { sim, phases, produced };
  }

  it('walks the agent to its desk, works and requests exactly one draft', () => {
    const { sim, produced, phases } = play([makeTask('drafting', { id: 'real' })], 1200);
    const agent = sim.agents.find((a) => a.id === AGENT)!;
    expect(agent.status).toBe('working');
    expect(agent.forced).toBe(true);
    expect(produced).toEqual(['real']);
    expect(phases.real?.kind).toBe('working');
  });

  it('a blocked task releases the agent back to autonomy', () => {
    const working = play([makeTask('drafting', { id: 'b' })], 600);
    expect(working.phases.b?.kind).toBe('working');
    const { sim } = play([blockedTask({ id: 'b' })], 2, working);
    const agent = sim.agents.find((a) => a.id === AGENT)!;
    expect(agent.forced).toBe(false);
  });
});

describe('directTasks — interrupted presentations (T079-03)', () => {
  it('"Pedir cambios" while presenting sends the agent from the whiteboard back to work', () => {
    const presenting = { d1: { kind: 'presenting', waitedMs: 0, ms: 500 } } as const;
    expect(directTasks(input([drafting], atBoard, presenting))).toEqual([
      WORK,
      { type: 'phase', taskId: 'd1', phase: { kind: 'to_desk' } },
    ]);
  });

  it('a task that leaves review while presenting releases the agent', () => {
    const approved = makeTask('approved', { id: 'd1' });
    const presenting = { d1: { kind: 'presenting', waitedMs: 0, ms: 500 } } as const;
    expect(directTasks(input([approved], atBoard, presenting))).toEqual([
      RELEASE,
      { type: 'phase', taskId: 'd1', phase: null },
    ]);
  });
});
