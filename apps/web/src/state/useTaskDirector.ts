import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import {
  TASKS_QUERY_KEY,
  useContentTasks,
  useTaskCommand,
  type TaskEnvelope,
} from '../api/contentTasks';
import type { OfficeStore, TaskPhase } from './store';
import { directTasks } from './taskDirector';

/** After a failed `produce`, the task waits this long (simulated time) before trying again. */
export const PRODUCE_RETRY_MS = 2000;

/**
 * Runs the task director on every simulation step (research R6): applies its orders (forced,
 * quiet), requests each draft once and keeps the visual phases in the store. Paused, the
 * simulation does not move, so nothing progresses.
 */
export function useTaskDirector(store: OfficeStore): void {
  const client = useQueryClient();
  // Keeps the task query active with the board closed: the office works without it (US2-8).
  useContentTasks();
  const produce = useTaskCommand('produce');
  const produceRef = useRef(produce.mutateAsync);
  produceRef.current = produce.mutateAsync;

  useEffect(() => {
    const inFlight = new Set<string>();
    /** Task id → simulated time when a failed produce may be retried. */
    const retryAt = new Map<string, number>();

    const requestDraft = (taskId: string, revision: number) => {
      inFlight.add(taskId);
      produceRef
        .current({ taskId, revision, body: {} })
        .then(
          (result) => (result.ok ? null : result.kind),
          () => 'save_failed',
        )
        .then((failure) => {
          if (failure === 'save_failed') {
            retryAt.set(taskId, store.getState().sim.timeMs + PRODUCE_RETRY_MS);
          }
          inFlight.delete(taskId);
        });
    };

    return store.subscribe((state, previous) => {
      if (state.sim === previous.sim) return;
      const elapsedMs = state.sim.timeMs - previous.sim.timeMs;
      const tasks = client.getQueryData<TaskEnvelope[]>(TASKS_QUERY_KEY) ?? [];
      const waiting = new Set(inFlight);
      for (const [taskId, at] of retryAt) {
        if (state.sim.timeMs < at) waiting.add(taskId);
        else retryAt.delete(taskId);
      }
      const actions = directTasks({
        tasks,
        sim: state.sim,
        phases: state.taskPhases,
        inFlight: waiting,
        elapsedMs,
      });
      if (actions.length === 0) return;

      let phases: Record<string, TaskPhase> | null = null;
      for (const action of actions) {
        if (action.type === 'order') {
          store.getState().sendOrder(action.agentId, action.order, { quiet: true });
        } else if (action.type === 'produce') {
          requestDraft(action.taskId, action.revision);
        } else {
          phases ??= { ...store.getState().taskPhases };
          if (action.phase) phases[action.taskId] = action.phase;
          else delete phases[action.taskId];
        }
      }
      if (phases) store.getState().setTaskPhases(phases);
    });
  }, [client, store]);
}

/** Mount point of the director inside the query provider (renders nothing). */
export function TaskDirector({ store }: { store: OfficeStore }): null {
  useTaskDirector(store);
  return null;
}
