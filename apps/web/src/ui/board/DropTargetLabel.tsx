import { useStore } from 'zustand';
import { officeStore, type OfficeStore } from '../../state/store';

/** Floating "Asignar a <Nombre>" while a dragged card is over a character (US2-2, FR-011). */
export function DropTargetLabel({ store = officeStore }: { store?: OfficeStore }) {
  const name = useStore(store, ({ dragTaskId, dropTargetAgentId, team }) =>
    dragTaskId !== null && dropTargetAgentId !== null
      ? (team.find((a) => a.id === dropTargetAgentId)?.name ?? null)
      : null,
  );
  if (name === null) return null;
  return (
    <div
      role="status"
      className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 rounded-full border border-white/70 bg-slate-800/95 px-3 py-1.5 text-sm font-semibold text-white shadow-lg select-none"
    >
      Asignar a {name}
    </div>
  );
}
