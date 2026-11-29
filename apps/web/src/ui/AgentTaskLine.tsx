import { useStore } from 'zustand';
import { useContentTasks } from '../api/contentTasks';
import type { OfficeStore } from '../state/store';

const PHASES = {
  to_desk: 'Camino al escritorio',
  working: 'Redactando',
  presenting: 'Presentando en la pizarra',
  done: null,
} as const;

/** "Redactando «título»" and its phase for the selected agent; opens the task (FR-014). */
export function AgentTaskLine({ store, agentId }: { store: OfficeStore; agentId: string }) {
  const { data } = useContentTasks();
  const phases = useStore(store, (s) => s.taskPhases);
  const tasks = data?.map((e) => e.task) ?? [];
  const drafting = tasks.find((t) => t.status === 'drafting' && t.assigneeId === agentId);
  const presenting = tasks.find(
    (t) => t.status === 'review' && t.assigneeId === agentId && phases[t.id]?.kind === 'presenting',
  );
  const task = drafting ?? presenting;
  if (!task) return null;

  const phase = task.blocked ? 'Bloqueada' : (PHASES[phases[task.id]?.kind ?? 'to_desk'] ?? null);
  const label = drafting ? `Redactando «${task.title}»` : `«${task.title}»`;
  return (
    <button
      type="button"
      aria-label={label}
      onClick={() => store.getState().openTaskDetail(task.id)}
      className="mt-2 block w-full rounded-md border border-sky-700/60 bg-sky-950/50 px-2 py-1 text-left text-xs hover:bg-sky-900/60 focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:outline-none"
    >
      <span className="block truncate font-medium">{label}</span>
      {phase ? (
        <span className={task.blocked ? 'text-amber-300' : 'text-sky-300'}>{phase}</span>
      ) : null}
    </button>
  );
}
