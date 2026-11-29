import { EMPTY_BRAND_KIT, evaluateCompleteness, missingLabels } from '@ai-hq/domain';
import { brandKitUiState, useBrandKit, type BrandKitUiState } from '../../api/brandKit';
import { officeStore, type OfficeStore } from '../../state/store';
import { BlockedReason, type BlockedView } from './BlockedReason';
import { ImportJsonButton } from './ImportJsonButton';
import { BUTTON } from './styles';

const IMPORT_ACTION = `${BUTTON} bg-slate-800 text-xs`;

/** What blocks generation for a UI state; null when the brand kit is complete (FR-015). */
export function blockedView(ui: BrandKitUiState): BlockedView | null {
  switch (ui.status) {
    case 'complete':
      return null;
    case 'missing':
      return { status: 'missing', missing: missingLabels(evaluateCompleteness(EMPTY_BRAND_KIT)) };
    case 'incomplete':
      return { status: 'incomplete', missing: missingLabels(ui.stored.completeness) };
    case 'invalid':
      return { status: 'invalid', errors: ui.issues.map((issue) => issue.message) };
    default:
      return { status: ui.status };
  }
}

/** Persistent "Generación bloqueada" notice above "Recentrar" (US3, ui-contract "Ubicación"). */
export function GenerationNotice({ store = officeStore }: { store?: OfficeStore }) {
  const query = useBrandKit();
  const view = blockedView(brandKitUiState(query));
  if (!view) return null;
  return (
    <section
      aria-label="Generación bloqueada"
      data-ui-control
      className="pointer-events-auto w-full rounded-lg border border-amber-500/40 bg-slate-900/95 p-3 text-slate-100 shadow-lg"
    >
      <BlockedReason
        view={view}
        onComplete={() => store.getState().openBrandKit('missing')}
        onRetry={() => void query.refetch()}
        onFix={() => store.getState().openBrandKit()}
        importAction={<ImportJsonButton className={IMPORT_ACTION} />}
      />
    </section>
  );
}
