import { useStore } from 'zustand';
import { NETWORKS, STATUS_LABELS, TASK_STATUSES } from '@ai-hq/domain';
import { Column } from './Column';
import { officeStore, type BoardView, type OfficeStore } from '../../state/store';

const VIEWS: readonly { readonly id: BoardView; readonly label: string }[] = [
  { id: 'status', label: 'Por estado' },
  { id: 'network', label: 'Por red' },
];

/**
 * Content board in the bottom 40 % of the window, between the team panel and the right column,
 * over the canvas; the office stays visible and usable above it (FR-028, ui-contract).
 */
export function Board({ store = officeStore }: { store?: OfficeStore }) {
  const open = useStore(store, (state) => state.boardOpen);
  const view = useStore(store, (state) => state.boardView);
  if (!open) return null;

  const columns =
    view === 'status'
      ? TASK_STATUSES.map((id) => ({ id, name: STATUS_LABELS[id] }))
      : NETWORKS.map(({ id, name }) => ({ id, name }));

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
      <div className="flex min-h-0 flex-1 gap-2 overflow-x-auto p-2">
        {columns.map(({ id, name }) => (
          <Column key={id} name={name} tasks={[]} renderCard={() => null} />
        ))}
      </div>
    </section>
  );
}
