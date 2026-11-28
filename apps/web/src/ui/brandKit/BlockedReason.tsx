import type { ReactNode } from 'react';
import { BUTTON } from './styles';

/** What blocks generation, as the office notice and the context dialog show it (FR-015). */
export type BlockedView =
  | { readonly status: 'loading' }
  | { readonly status: 'missing' | 'incomplete'; readonly missing: readonly string[] }
  | { readonly status: 'invalid'; readonly errors: readonly string[] }
  | { readonly status: 'read_error' };

export interface BlockedReasonProps {
  readonly view: BlockedView;
  onComplete(): void;
  onRetry(): void;
  onFix(): void;
  /** "Importar JSON" of the `invalid` state (wired by the exchange, T065). */
  readonly importAction?: ReactNode;
}

const TEXT: Readonly<Record<BlockedView['status'], string>> = {
  loading: 'Cargando brand kit…',
  missing: 'Generación bloqueada: crea tu brand kit',
  incomplete: 'Generación bloqueada: completa el brand kit',
  invalid: 'Generación bloqueada: el brand kit guardado no es válido',
  read_error: 'Generación bloqueada: no se pudo cargar el brand kit',
};

const ACTION = `${BUTTON} bg-slate-800 text-xs`;

function Collapsed({ label, items }: { label: string; items: readonly string[] }) {
  return (
    <details aria-label={label} className="mt-1 text-xs text-slate-300">
      <summary className="cursor-pointer select-none">
        {label} ({items.length})
      </summary>
      {/* Bounded so a long list scrolls instead of growing over the agent panel (FR-032). */}
      <ul className="mt-1 max-h-32 list-disc space-y-0.5 overflow-y-auto pl-4">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </details>
  );
}

/** Shared text and actions of each blocked state (ui-contract, `BlockedReason`). */
export function BlockedReason({
  view,
  onComplete,
  onRetry,
  onFix,
  importAction,
}: BlockedReasonProps) {
  return (
    <div>
      <p className="text-sm font-medium">{TEXT[view.status]}</p>
      {view.status === 'missing' || view.status === 'incomplete' ? (
        <>
          <Collapsed label="Qué falta" items={view.missing} />
          <div className="mt-2 flex gap-2">
            <button type="button" className={ACTION} onClick={onComplete}>
              Completar brand kit
            </button>
          </div>
        </>
      ) : null}
      {view.status === 'invalid' ? (
        <>
          <Collapsed label="Errores" items={view.errors} />
          <div className="mt-2 flex gap-2">
            <button type="button" className={ACTION} onClick={onFix}>
              Corregir brand kit
            </button>
            {importAction}
          </div>
        </>
      ) : null}
      {view.status === 'read_error' ? (
        <div className="mt-2 flex gap-2">
          <button type="button" className={ACTION} onClick={onRetry}>
            Reintentar
          </button>
        </div>
      ) : null}
    </div>
  );
}
