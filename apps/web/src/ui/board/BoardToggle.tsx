import { useStore } from 'zustand';
import { officeStore, type OfficeStore } from '../../state/store';

/**
 * Always visible button that opens and closes the content board, left of "Recentrar" and right of
 * the open board; shortcut `B` (FR-028).
 */
export function BoardToggle({ store = officeStore }: { store?: OfficeStore }) {
  const open = useStore(store, (state) => state.boardOpen);
  return (
    <button
      type="button"
      data-ui-control
      aria-expanded={open}
      onClick={() => store.getState().toggleBoard()}
      className="absolute right-[7.5rem] bottom-4 rounded-md border border-slate-600 bg-slate-800/90 px-3 py-1.5 text-sm font-medium text-slate-100 shadow-lg hover:bg-slate-700 focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:outline-none aria-expanded:border-sky-400 aria-expanded:bg-sky-900"
    >
      Tablero
    </button>
  );
}
