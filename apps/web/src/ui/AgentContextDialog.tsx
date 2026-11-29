import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { useStore } from 'zustand';
import { buildAgentContext, type AgentProfile } from '@ai-hq/domain';
import { uiStateOf, useRefreshBrandKit, type BrandKitUiState } from '../api/brandKit';
import { officeStore, type OfficeStore } from '../state/store';
import { BlockedReason } from './brandKit/BlockedReason';
import { ImportJsonButton } from './brandKit/ImportJsonButton';

import { blockedView } from './brandKit/GenerationNotice';
import { BUTTON, DIALOG } from './brandKit/styles';

/** "Ver contexto" of the selected agent (US4, FR-021); renders nothing while closed. */
export function AgentContextDialog({ store = officeStore }: { store?: OfficeStore }) {
  const agentId = useStore(store, (state) => state.contextAgentId);
  const profile = useStore(store, (state) => state.team.find((a) => a.id === agentId) ?? null);
  if (!profile) return null;
  return <ContextDialog key={profile.id} store={store} profile={profile} />;
}

function ContextDialog({ store, profile }: { store: OfficeStore; profile: AgentProfile }) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element | null>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const id = useId();
  const refresh = useRefreshBrandKit();
  const [ui, setUi] = useState<BrandKitUiState>({ status: 'loading' });

  // The saved brand kit is read again on every open (FR-021).
  const load = useCallback(() => {
    setUi({ status: 'loading' });
    refresh().then(
      (data) => setUi(uiStateOf(data)),
      () => setUi({ status: 'read_error' }),
    );
    // `refresh` only closes over the stable query client.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    opener.current = document.activeElement;
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    closeButton.current?.focus();
    return () => {
      if (dialog?.open) dialog.close();
      const previous = opener.current;
      queueMicrotask(() => {
        if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
      });
    };
  }, []);

  useEffect(load, [load]);

  const close = () => store.getState().closeContext();
  const onKeyDown = (event: KeyboardEvent<HTMLDialogElement>) => {
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    }
  };

  const view = blockedView(ui);
  const context =
    ui.status === 'complete' ? buildAgentContext(ui.stored.brandKit, profile.systemPrompt) : null;

  return (
    <dialog
      ref={ref}
      aria-labelledby={`${id}-title`}
      data-ui-control
      onKeyDown={onKeyDown}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      className={`${DIALOG} max-h-[90vh] w-[44rem] overflow-y-auto`}
    >
      <h2 id={`${id}-title`} className="text-lg font-semibold">
        Contexto de {profile.name}
      </h2>
      {context?.ok ? (
        <label className="mt-3 block text-sm">
          Contexto para la IA
          <textarea
            readOnly
            rows={20}
            value={context.text}
            className="mt-1 w-full rounded-md border border-slate-600 bg-slate-800 p-2 font-mono text-xs text-slate-100"
          />
        </label>
      ) : null}
      {view ? (
        <div className="mt-3">
          <BlockedReason
            view={view}
            onComplete={() => store.getState().openBrandKit('missing')}
            onRetry={load}
            onFix={() => store.getState().openBrandKit()}
            importAction={
              <ImportJsonButton
                className={`${BUTTON} bg-slate-800 text-xs`}
                onImported={(stored) => setUi(uiStateOf(stored))}
              />
            }
          />
        </div>
      ) : null}
      <div className="mt-4 flex justify-end">
        <button ref={closeButton} type="button" className={BUTTON} onClick={close}>
          Cerrar
        </button>
      </div>
    </dialog>
  );
}
