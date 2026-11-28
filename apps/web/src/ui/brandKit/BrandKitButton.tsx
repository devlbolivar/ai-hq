import { officeStore, type OfficeStore } from '../../state/store';

/** Always visible entry to the brand kit form (FR-030). */
export function BrandKitButton({ store = officeStore }: { store?: OfficeStore }) {
  return (
    <button
      type="button"
      data-ui-control
      data-brand-kit-button
      onClick={() => store.getState().openBrandKit()}
      className="pointer-events-auto rounded-md border border-slate-600 bg-slate-800/90 px-3 py-1.5 text-sm font-medium text-slate-100 shadow-lg hover:bg-slate-700 focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:outline-none"
    >
      Brand kit
    </button>
  );
}
