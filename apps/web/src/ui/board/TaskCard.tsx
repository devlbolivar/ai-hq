import type { CSSProperties, DragEvent, ReactNode } from 'react';
import {
  FORMAT_LABELS,
  NETWORKS,
  PRIORITY_LABELS,
  STATUS_LABELS,
  isOverdue,
  type ContentTask,
} from '@ai-hq/domain';
import { NETWORK_COLORS } from '../../render/palette';
import type { BoardView, TaskPhase } from '../../state/store';
import { elapsedLabel, formatCivilDate, formatSchedule } from './time';

export interface TaskCardProps {
  readonly task: ContentTask;
  readonly view: BoardView;
  /** Visual phase from the task director while the agent works on it (FR-014). */
  readonly phase: TaskPhase | null;
  readonly nowMs: number;
  /** Local `YYYY-MM-DD`, for "Vencida". */
  readonly today: string;
  /** Current agent names (agent edits are not persisted: the card shows the live name). */
  readonly agentNames: Readonly<Record<string, string>>;
  onOpen(): void;
  onDragStart?(taskId: string): void;
  onDragEnd?(): void;
  /** "Mover…" menu, above the card's own button. */
  readonly menu?: ReactNode;
}

const PHASE_LABELS: Record<TaskPhase['kind'], string | null> = {
  to_desk: 'Camino al escritorio',
  working: 'Redactando',
  presenting: 'Presentando',
  done: null,
};

const networkName = (id: ContentTask['platform']) => NETWORKS.find((n) => n.id === id)?.name ?? id;

function phaseLabel(task: ContentTask, phase: TaskPhase | null): string | null {
  if (task.blocked) return 'Bloqueada';
  return phase ? PHASE_LABELS[phase.kind] : null;
}

/** Card of a task on the board (FR-030, ui-contract "Tarjeta"). */
export function TaskCard({
  task,
  view,
  phase,
  nowMs,
  today,
  agentNames,
  onOpen,
  onDragStart,
  onDragEnd,
  menu,
}: TaskCardProps) {
  const latest = task.outputs.at(-1);
  const violations = latest?.violations.length ?? 0;
  const assignee = task.assigneeId ? (agentNames[task.assigneeId] ?? task.assigneeId) : null;
  const status = phaseLabel(task, phase);
  const color = { '--network-color': NETWORK_COLORS[task.platform] } as CSSProperties;

  const dragStart = (event: DragEvent<HTMLLIElement>) => {
    event.dataTransfer.setData('text/plain', task.id);
    event.dataTransfer.effectAllowed = 'move';
    onDragStart?.(task.id);
  };

  return (
    <li
      draggable
      onDragStart={dragStart}
      onDragEnd={() => onDragEnd?.()}
      className="relative mb-1.5 rounded-md border border-slate-700 bg-slate-900 p-2 text-xs shadow"
    >
      {menu ? <div className="float-right ml-1">{menu}</div> : null}
      <button
        type="button"
        onClick={onOpen}
        className="block w-full text-left text-sm font-medium after:absolute after:inset-0 focus-visible:outline-none after:focus-visible:rounded-md after:focus-visible:ring-2 after:focus-visible:ring-sky-400"
      >
        {task.title}
      </button>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-slate-300">
        <span style={color} className="font-semibold text-(--network-color)">
          {networkName(task.platform)}
        </span>
        <span>{FORMAT_LABELS[task.format]}</span>
        <span>Prioridad {PRIORITY_LABELS[task.priority].toLowerCase()}</span>
        {view === 'network' && <span className="text-slate-100">{STATUS_LABELS[task.status]}</span>}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-slate-400">
        {assignee && <span className="text-slate-200">{assignee}</span>}
        {status && (
          <span className={task.blocked ? 'font-semibold text-amber-300' : 'text-sky-300'}>
            {status}
          </span>
        )}
        {task.schedule && <span>Programada: {formatSchedule(task.schedule)}</span>}
        {task.dueDate && <span>Límite: {formatCivilDate(task.dueDate)}</span>}
        {isOverdue(task, today) && <span className="font-semibold text-rose-300">Vencida</span>}
        {violations > 0 && (
          <span
            aria-label={`${violations} ${violations === 1 ? 'incumplimiento' : 'incumplimientos'}`}
            className="font-semibold text-amber-300"
          >
            ⚠ {violations}
          </span>
        )}
        {latest?.source === 'simulated' && <span>Simulado</span>}
        <span className="ml-auto">
          {elapsedLabel(task.history.at(-1)?.at ?? task.updatedAt, nowMs)}
        </span>
      </div>
    </li>
  );
}
