import { useStore } from 'zustand';
import {
  NETWORKS,
  STATUS_LABELS,
  TASK_STATUSES,
  availableMoves,
  type ContentTask,
  type TaskStatus,
} from '@ai-hq/domain';
import { useContentTasks } from '../../api/contentTasks';
import { officeStore, type BoardView, type OfficeStore } from '../../state/store';
import { Column } from './Column';
import { MoveMenu } from './MoveMenu';
import { useMoveTask } from './moves';
import { TaskCard } from './TaskCard';
import { useClock } from './useClock';

const VIEWS: readonly { readonly id: BoardView; readonly label: string }[] = [
  { id: 'status', label: 'Por estado' },
  { id: 'network', label: 'Por red' },
];

const SMALL = 'rounded border border-slate-500 px-2 py-0.5 text-xs hover:bg-slate-700';

function BoardNotice({ store }: { store: OfficeStore }) {
  const notice = useStore(store, (s) => s.taskNotice);
  if (!notice) return null;
  const { retry } = notice;
  return (
    <div
      role="alert"
      key={notice.id}
      className="mx-2 mt-2 flex items-center gap-2 rounded-md border border-rose-400/60 bg-rose-950/60 px-3 py-1.5 text-sm"
    >
      <span className="flex-1">{notice.message}</span>
      {retry ? (
        <button
          type="button"
          className={SMALL}
          onClick={() => {
            store.getState().dismissTaskNotice();
            retry();
          }}
        >
          Reintentar
        </button>
      ) : null}
      <button
        type="button"
        aria-label="Cerrar aviso"
        className={SMALL}
        onClick={() => store.getState().dismissTaskNotice()}
      >
        ×
      </button>
    </div>
  );
}

/**
 * Content board in the bottom 40 % of the window, between the team panel and the right column,
 * over the canvas; the office stays visible and usable above it (FR-028, ui-contract).
 */
export function Board({ store = officeStore }: { store?: OfficeStore }) {
  const open = useStore(store, (state) => state.boardOpen);
  if (!open) return null;
  return <OpenBoard store={store} />;
}

function OpenBoard({ store }: { store: OfficeStore }) {
  const view = useStore(store, (state) => state.boardView);
  const team = useStore(store, (state) => state.team);
  const phases = useStore(store, (state) => state.taskPhases);
  const dragTaskId = useStore(store, (state) => state.dragTaskId);
  const move = useMoveTask(store);
  const query = useContentTasks();
  const { nowMs, today } = useClock();
  const tasks = query.data?.map((e) => e.task) ?? [];
  const envelopeOf = (id: string) => query.data?.find((e) => e.task.id === id);
  const dragged = dragTaskId ? tasks.find((t) => t.id === dragTaskId) : undefined;
  const moveTo = (taskId: string, target: TaskStatus) => {
    const envelope = envelopeOf(taskId);
    if (envelope) move(envelope, target);
  };
  const agentNames = Object.fromEntries(team.map((a) => [a.id, a.name]));

  const columns: { id: string; name: string; tasks: ContentTask[] }[] =
    view === 'status'
      ? TASK_STATUSES.map((id) => ({
          id,
          name: STATUS_LABELS[id],
          tasks: tasks.filter((t) => t.status === id),
        }))
      : NETWORKS.map(({ id, name }) => ({
          id,
          name,
          tasks: tasks.filter((t) => t.platform === id),
        }));

  const renderCard = (task: ContentTask) => (
    <TaskCard
      key={task.id}
      task={task}
      view={view}
      phase={phases[task.id] ?? null}
      nowMs={nowMs}
      today={today}
      agentNames={agentNames}
      onOpen={() => store.getState().openTaskDetail(task.id)}
      onDragStart={(id) => store.getState().startTaskDrag(id)}
      onDragEnd={() => store.getState().endTaskDrag()}
      menu={<MoveMenu task={task} onMove={(target) => moveTo(task.id, target)} />}
    />
  );
  // Status view: dropping on a column is the action of that transition (FR-031).
  const dropProps = (id: string) => {
    if (view !== 'status') return {};
    const target = id as TaskStatus;
    return {
      dropValid: dragged !== undefined && availableMoves(dragged).includes(target),
      onDrop: () => {
        const taskId = store.getState().dragTaskId;
        store.getState().endTaskDrag();
        if (taskId) moveTo(taskId, target);
      },
    };
  };

  return (
    <section
      aria-label="Tablero de contenido"
      data-ui-control
      className="absolute right-[20rem] bottom-0 left-[18rem] flex h-[40vh] min-h-[240px] flex-col rounded-t-lg border border-b-0 border-slate-700 bg-slate-900/95 text-slate-100 shadow-2xl"
    >
      <header className="flex items-center gap-3 border-b border-slate-700 px-3 py-2">
        <h2 className="text-sm font-semibold">Tablero</h2>
        <div role="radiogroup" aria-label="Vista" className="flex gap-2 text-xs">
          {VIEWS.map(({ id, label }) => (
            <label key={id} className="flex cursor-pointer items-center gap-1">
              <input
                type="radio"
                name="board-view"
                checked={view === id}
                onChange={() => store.getState().setBoardView(id)}
              />
              {label}
            </label>
          ))}
        </div>
        <button
          type="button"
          onClick={() => store.getState().openNewTask()}
          className="ml-auto rounded-md border border-sky-500/70 bg-sky-800/80 px-3 py-1 text-sm font-medium hover:bg-sky-700 focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:outline-none"
        >
          Nueva tarea
        </button>
      </header>
      {query.isError ? (
        <div
          role="alert"
          className="mx-2 mt-2 flex items-center gap-2 rounded-md border border-rose-400/60 bg-rose-950/60 px-3 py-1.5 text-sm"
        >
          <span className="flex-1">No se pudieron leer las tareas</span>
          <button type="button" className={SMALL} onClick={() => void query.refetch()}>
            Reintentar
          </button>
        </div>
      ) : null}
      <BoardNotice store={store} />
      <div className="flex min-h-0 flex-1 gap-2 overflow-x-auto p-2">
        {columns.map((column) => (
          <Column
            key={column.id}
            name={column.name}
            tasks={column.tasks}
            renderCard={renderCard}
            {...dropProps(column.id)}
          />
        ))}
      </div>
    </section>
  );
}
