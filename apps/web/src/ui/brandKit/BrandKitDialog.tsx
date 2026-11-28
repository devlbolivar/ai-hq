import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { useIsMutating } from '@tanstack/react-query';
import { useStore } from 'zustand';
import {
  BRAND_LIMITS,
  EMPTY_BRAND_KIT,
  bannedWordWarnings,
  evaluateCompleteness,
  firstMissingField,
  LANGUAGES,
  missingLabels,
  validateBrandKit,
  type BrandKit,
  type FieldRef,
  type IssuePath,
  type LanguageId,
} from '@ai-hq/domain';
import { useRefreshBrandKit, useSaveBrandKit } from '../../api/brandKit';
import { officeStore, type OfficeStore } from '../../state/store';
import { ConfirmDialog } from './ConfirmDialog';
import {
  draftKit,
  draftReducer,
  initDraft,
  isDirty,
  LIST_MAX,
  type DraftAction,
  type DraftState,
  type TextList,
} from './draft';
import { itemMessages, messagesByPath, pathKey } from './issues';
import { downloadExport } from './exchange';
import { ImportJsonButton } from './ImportJsonButton';
import { ListField } from './ListField';
import { NetworkFields } from './NetworkFields';
import { BUTTON, DIALOG, INPUT, PRIMARY_BUTTON } from './styles';

type Phase =
  | { readonly name: 'loading' }
  | { readonly name: 'error' }
  | { readonly name: 'ready'; readonly kit: BrandKit };

/** Brand kit form (US1–US2, FR-030); renders nothing while closed. */
export function BrandKitDialog({ store = officeStore }: { store?: OfficeStore }) {
  const open = useStore(store, (state) => state.brandKitOpen);
  if (!open) return null;
  return <OpenDialog store={store} />;
}

/** Element focused before the form opened, to give the focus back on close (ui-contract). */
function restoreFocus(opener: Element | null) {
  if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
  else document.querySelector<HTMLElement>('[data-brand-kit-button]')?.focus();
}

function OpenDialog({ store }: { store: OfficeStore }) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element | null>(null);
  const id = useId();
  const refresh = useRefreshBrandKit();
  const [phase, setPhase] = useState<Phase>({ name: 'loading' });
  const [confirmClose, setConfirmClose] = useState(false);
  const dirtyRef = useRef(false);

  // Read the saved kit again on every open (two tabs: the last save wins, research R7).
  const load = useCallback(() => {
    setPhase({ name: 'loading' });
    refresh().then(
      (data) =>
        setPhase({ name: 'ready', kit: data.state === 'stored' ? data.brandKit : EMPTY_BRAND_KIT }),
      () => setPhase({ name: 'error' }),
    );
    // `refresh` only closes over the stable query client.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    opener.current = document.activeElement;
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      if (dialog?.open) dialog.close();
      const previous = opener.current;
      queueMicrotask(() => restoreFocus(previous));
    };
  }, []);

  useEffect(load, [load]);

  const close = () => store.getState().closeBrandKit();
  const requestClose = () => (dirtyRef.current ? setConfirmClose(true) : close());

  const onKeyDown = (event: KeyboardEvent<HTMLDialogElement>) => {
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      requestClose();
    }
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby={`${id}-title`}
      data-ui-control
      onKeyDown={onKeyDown}
      onCancel={(event) => {
        event.preventDefault();
        requestClose();
      }}
      className={`${DIALOG} max-h-[90vh] w-[48rem] overflow-y-auto`}
    >
      <h2 id={`${id}-title`} className="text-lg font-semibold">
        Brand kit
      </h2>
      {phase.name === 'loading' ? <p className="mt-4 text-sm text-slate-300">Cargando…</p> : null}
      {phase.name === 'error' ? (
        <div className="mt-4 flex items-center gap-3">
          <p className="text-sm text-rose-300">No se pudo cargar el brand kit</p>
          <button type="button" className={BUTTON} onClick={load}>
            Reintentar
          </button>
          <button type="button" className={BUTTON} onClick={close}>
            Cerrar
          </button>
        </div>
      ) : null}
      {phase.name === 'ready' ? (
        <BrandKitForm
          initial={phase.kit}
          focusMissing={store.getState().brandKitFocus === 'missing'}
          onDirtyChange={(dirty) => {
            dirtyRef.current = dirty;
          }}
          onClose={requestClose}
        />
      ) : null}
      {confirmClose ? (
        <ConfirmDialog
          message="¿Descartar los cambios sin guardar?"
          onConfirm={close}
          onCancel={() => setConfirmClose(false)}
        />
      ) : null}
    </dialog>
  );
}

/** `data-field` of the control that receives the focus for a missing field (FR-015). */
function fieldTarget(ref: FieldRef, kit: BrandKit): string {
  if ('brand' in ref) {
    const list: Partial<Record<string, readonly unknown[]>> = {
      'voice.doExamples': kit.voice.doExamples,
      'voice.dontExamples': kit.voice.dontExamples,
      pillars: kit.pillars,
      ctas: kit.ctas,
      languages: kit.languages,
    };
    const items = list[ref.brand];
    if (items === undefined) return ref.brand;
    if (ref.brand === 'languages') return 'languages.add';
    return items.length > 0 ? `${ref.brand}.0` : `${ref.brand}.add`;
  }
  return `networks.${ref.network}.${ref.field}`;
}

/** Focuses the control of `key`, or of its closest parent path ("networks.x.formats.0" → formats). */
function focusField(root: HTMLElement | null, key: string) {
  const parts = key.split('.');
  for (let n = parts.length; n > 0; n--) {
    const target = root?.querySelector<HTMLElement>(
      `[data-field="${parts.slice(0, n).join('.')}"]`,
    );
    if (target) {
      target.focus();
      return;
    }
  }
}

type SaveStatus = 'idle' | 'saved' | 'failed';

interface BrandKitFormProps {
  readonly initial: BrandKit;
  readonly focusMissing: boolean;
  onDirtyChange(dirty: boolean): void;
  onClose(): void;
}

function BrandKitForm({ initial, focusMissing, onDirtyChange, onClose }: BrandKitFormProps) {
  const root = useRef<HTMLFormElement>(null);
  const [state, dispatch] = useReducer(draftReducer, initial, initDraft);
  const [showErrors, setShowErrors] = useState(false);
  const [serverIssues, setServerIssues] = useState<
    readonly { path: IssuePath; message: string }[] | null
  >(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const save = useSaveBrandKit();
  const mutating = useIsMutating();
  const [exportNote, setExportNote] = useState<string | null>(null);
  const kit = draftKit(state);
  const dirty = isDirty(state);
  const completeness = evaluateCompleteness(kit);
  const domainIssues = validateBrandKit(kit);
  const issues = serverIssues ?? (showErrors ? domainIssues : []);
  const errors = messagesByPath(issues);
  const warnings = messagesByPath(
    bannedWordWarnings(kit).map(({ path, word }) => ({
      path,
      message: `Contiene la palabra prohibida «${word}»`,
    })),
  );

  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);

  useEffect(() => {
    const target = focusMissing ? firstMissingField(evaluateCompleteness(initial)) : null;
    focusField(root.current, target ? fieldTarget(target, initial) : 'niche');
    // Only once, on the kit read when the form opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const change = (action: DraftAction) => {
    dispatch(action);
    setServerIssues(null);
    setSaveStatus('idle');
  };

  const submit = async () => {
    if (domainIssues.length > 0) {
      setShowErrors(true);
      setServerIssues(null);
      queueMicrotask(() => focusField(root.current, pathKey(domainIssues[0]!.path)));
      return;
    }
    try {
      const result = await save.mutateAsync(kit);
      if (result.ok) {
        dispatch({ type: 'hydrate', kit: result.state.brandKit });
        setShowErrors(false);
        setServerIssues(null);
        setSaveStatus('saved');
      } else {
        setServerIssues(result.issues);
        setSaveStatus('idle');
        const first = result.issues[0];
        if (first) queueMicrotask(() => focusField(root.current, pathKey(first.path)));
      }
    } catch {
      setSaveStatus('failed');
    }
  };

  // Saving and importing exclude each other (research R7).
  const busy = mutating > 0;
  const exportKit = async () => {
    try {
      await downloadExport();
      setExportNote(dirty ? 'Exportado. Los cambios sin guardar no están incluidos.' : null);
    } catch {
      setExportNote('No se pudo exportar');
    }
  };
  const list = (
    listKey: TextList,
    label: string,
    itemLabel: string,
    addLabel: string,
    maxLength: number,
    multiline = false,
  ) => (
    <ListSection error={errors.get(listKey)}>
      <ListField
        label={label}
        itemLabel={itemLabel}
        addLabel={addLabel}
        path={listKey}
        items={
          listKey === 'voice.doExamples'
            ? kit.voice.doExamples
            : listKey === 'voice.dontExamples'
              ? kit.voice.dontExamples
              : kit[listKey]
        }
        max={LIST_MAX[listKey]}
        maxLength={maxLength}
        multiline={multiline}
        errors={itemMessages(errors, listKey)}
        warnings={itemMessages(warnings, listKey)}
        onChange={(index, value) => change({ type: 'setItem', list: listKey, index, value })}
        onAdd={() => change({ type: 'addItem', list: listKey })}
        onRemove={(index) => change({ type: 'removeItem', list: listKey, index })}
        onMove={(index, delta) => change({ type: 'moveItem', list: listKey, index, delta })}
      />
    </ListSection>
  );

  return (
    <form
      ref={root}
      // The domain validates (FR-008): native constraints (max=21…) must not block the submit.
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <CompletenessStatus complete={completeness.complete} missing={missingLabels(completeness)} />

      <section className="mt-4">
        <h3 className="text-sm font-semibold">Marca</h3>
        <TextField
          label="Nicho"
          path="niche"
          value={kit.niche}
          max={BRAND_LIMITS.niche}
          error={errors.get('niche')}
          onChange={(value) => change({ type: 'setText', field: 'niche', value })}
        />
        <TextField
          label="Audiencia"
          path="audience"
          multiline
          value={kit.audience}
          max={BRAND_LIMITS.audience}
          error={errors.get('audience')}
          onChange={(value) => change({ type: 'setText', field: 'audience', value })}
        />
      </section>

      <section className="mt-4">
        <h3 className="text-sm font-semibold">Voz y tono</h3>
        <TextField
          label="Voz y tono"
          path="voice.description"
          multiline
          value={kit.voice.description}
          max={BRAND_LIMITS.voiceDescription}
          error={errors.get('voice.description')}
          onChange={(value) => change({ type: 'setText', field: 'voice.description', value })}
        />
        {list(
          'voice.doExamples',
          'Ejemplos «sí»',
          'Ejemplo «sí»',
          'Añadir ejemplo «sí»',
          BRAND_LIMITS.example,
          true,
        )}
        {list(
          'voice.dontExamples',
          'Ejemplos «no»',
          'Ejemplo «no»',
          'Añadir ejemplo «no»',
          BRAND_LIMITS.example,
          true,
        )}
      </section>

      <section className="mt-4">
        <h3 className="text-sm font-semibold">Pilares y CTAs</h3>
        {list('pillars', 'Pilares de contenido', 'Pilar', 'Añadir pilar', BRAND_LIMITS.pillar)}
        {list('ctas', 'CTAs', 'CTA', 'Añadir CTA', BRAND_LIMITS.cta)}
      </section>

      <section className="mt-4">
        <h3 className="text-sm font-semibold">Palabras prohibidas y links</h3>
        {list(
          'bannedWords',
          'Palabras prohibidas',
          'Palabra prohibida',
          'Añadir palabra prohibida',
          BRAND_LIMITS.bannedWord,
        )}
        <LinksField state={state} errors={errors} onChange={change} />
      </section>

      <LanguagesField languages={kit.languages} errors={errors} onChange={change} />

      <NetworkFields state={state} dispatch={change} issues={issues} />

      <div className="sticky bottom-0 mt-5 flex items-center gap-2 border-t border-slate-700 bg-slate-900 pt-3">
        <button type="submit" className={PRIMARY_BUTTON} disabled={busy}>
          Guardar
        </button>
        <button type="button" className={BUTTON} onClick={onClose}>
          Cerrar
        </button>
        <button type="button" className={BUTTON} onClick={() => void exportKit()}>
          Exportar JSON
        </button>
        <ImportJsonButton
          dirty={dirty}
          disabled={busy}
          onImported={(stored) => {
            dispatch({ type: 'hydrate', kit: stored.brandKit });
            setShowErrors(false);
            setServerIssues(null);
            setSaveStatus('idle');
          }}
        />
        <div role="status" className="ml-2 flex items-center gap-2 text-sm">
          {exportNote ? <span className="text-amber-200">{exportNote}</span> : null}
          {saveStatus === 'saved' ? (
            <span className="text-emerald-300">Brand kit guardado</span>
          ) : null}
          {saveStatus === 'failed' ? (
            <>
              <span className="text-rose-300">No se pudo guardar</span>
              <button
                type="button"
                className={BUTTON}
                disabled={busy}
                onClick={() => void submit()}
              >
                Reintentar
              </button>
            </>
          ) : null}
        </div>
      </div>
    </form>
  );
}

function CompletenessStatus({
  complete,
  missing,
}: {
  complete: boolean;
  missing: readonly string[];
}) {
  return (
    <div
      role="status"
      aria-label="Estado del brand kit"
      className="mt-2 rounded-md border border-slate-700 p-2 text-sm"
    >
      <span className={complete ? 'text-emerald-300' : 'text-amber-300'}>
        {complete ? 'Completo' : 'Incompleto'}
      </span>
      {!complete ? (
        <details aria-label="Qué falta" className="mt-1 text-xs text-slate-300">
          <summary className="cursor-pointer select-none">Qué falta ({missing.length})</summary>
          <ul className="mt-1 list-disc pl-4">
            {missing.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

function ListSection({ error, children }: { error: string | undefined; children: ReactNode }) {
  return (
    <div>
      {children}
      {error ? <p className="mt-1 text-xs text-rose-300">{error}</p> : null}
    </div>
  );
}

interface TextFieldProps {
  readonly label: string;
  readonly path: string;
  readonly value: string;
  readonly max: number;
  readonly multiline?: boolean;
  readonly error: string | undefined;
  onChange(value: string): void;
}

function TextField({
  label,
  path,
  value,
  max,
  multiline = false,
  error,
  onChange,
}: TextFieldProps) {
  const id = useId();
  const props = {
    id,
    value,
    maxLength: max,
    className: INPUT,
    'data-field': path,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': [`${id}-count`, error ? `${id}-error` : null].filter(Boolean).join(' '),
    onChange: (event: { target: { value: string } }) => onChange(event.target.value),
  };
  return (
    <div className="mt-2">
      <label htmlFor={id} className="text-sm text-slate-200">
        {label}
      </label>
      {multiline ? <textarea rows={3} {...props} /> : <input type="text" {...props} />}
      <p id={`${id}-count`} className="text-right text-xs text-slate-400">
        {value.length}/{max}
      </p>
      {error ? (
        <p id={`${id}-error`} className="text-xs text-rose-300">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function LinksField({
  state,
  errors,
  onChange,
}: {
  state: DraftState;
  errors: ReadonlyMap<string, string>;
  onChange(action: DraftAction): void;
}) {
  const id = useId();
  const links = draftKit(state).links;
  const small = `${BUTTON} px-2 py-1 text-xs`;
  return (
    <fieldset className="mt-3">
      <legend className="text-sm font-medium text-slate-200">Links</legend>
      <ol className="mt-1 space-y-2">
        {links.map((link, index) => {
          const name = `Link ${index + 1}`;
          const part = (key: 'url' | 'label', label: string, max: number) => {
            const error = errors.get(`links.${index}.${key}`);
            const errorId = `${id}-${index}-${key}`;
            return (
              <div className="flex-1">
                <input
                  type="text"
                  aria-label={`${name}: ${label}`}
                  data-field={`links.${index}.${key}`}
                  className={INPUT}
                  maxLength={max}
                  value={link[key]}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? errorId : undefined}
                  onChange={(event) =>
                    onChange({ type: 'setLink', index, part: key, value: event.target.value })
                  }
                />
                {error ? (
                  <p id={errorId} className="text-xs text-rose-300">
                    {error}
                  </p>
                ) : null}
              </div>
            );
          };
          return (
            <li key={index} className="flex items-start gap-1">
              {part('url', 'dirección', BRAND_LIMITS.linkUrl)}
              {part('label', 'etiqueta', BRAND_LIMITS.linkLabel)}
              <button
                type="button"
                className={small}
                aria-label={`Subir ${name}`}
                disabled={index === 0}
                onClick={() => onChange({ type: 'moveItem', list: 'links', index, delta: -1 })}
              >
                ↑
              </button>
              <button
                type="button"
                className={small}
                aria-label={`Bajar ${name}`}
                disabled={index === links.length - 1}
                onClick={() => onChange({ type: 'moveItem', list: 'links', index, delta: 1 })}
              >
                ↓
              </button>
              <button
                type="button"
                className={small}
                aria-label={`Quitar ${name}`}
                onClick={() => onChange({ type: 'removeItem', list: 'links', index })}
              >
                ✕
              </button>
            </li>
          );
        })}
      </ol>
      {errors.get('links') ? (
        <p className="mt-1 text-xs text-rose-300">{errors.get('links')}</p>
      ) : null}
      <button
        type="button"
        className={`${small} mt-2`}
        data-field="links.add"
        disabled={links.length >= LIST_MAX.links}
        onClick={() => onChange({ type: 'addItem', list: 'links' })}
      >
        Añadir link
      </button>
    </fieldset>
  );
}

function LanguagesField({
  languages,
  errors,
  onChange,
}: {
  languages: readonly LanguageId[];
  errors: ReadonlyMap<string, string>;
  onChange(action: DraftAction): void;
}) {
  const small = `${BUTTON} px-2 py-1 text-xs`;
  const nameOf = (id: string) => LANGUAGES.find((language) => language.id === id)?.name ?? id;
  const available = LANGUAGES.filter((language) => !languages.includes(language.id));
  const itemErrors = itemMessages(errors, 'languages');
  return (
    <fieldset className="mt-4">
      <legend className="text-sm font-semibold">Idiomas</legend>
      <ol className="mt-1 space-y-1">
        {languages.map((language, index) => {
          const name = nameOf(language);
          return (
            <li
              key={language}
              className="flex items-center gap-1 text-sm"
              data-field={`languages.${index}`}
              tabIndex={-1}
            >
              <span className="flex-1">{index === 0 ? `${name} (principal)` : name}</span>
              <button
                type="button"
                className={small}
                aria-label={`Subir ${name}`}
                disabled={index === 0}
                onClick={() => onChange({ type: 'moveItem', list: 'languages', index, delta: -1 })}
              >
                ↑
              </button>
              <button
                type="button"
                className={small}
                aria-label={`Bajar ${name}`}
                disabled={index === languages.length - 1}
                onClick={() => onChange({ type: 'moveItem', list: 'languages', index, delta: 1 })}
              >
                ↓
              </button>
              <button
                type="button"
                className={small}
                aria-label={`Quitar ${name}`}
                onClick={() => onChange({ type: 'removeItem', list: 'languages', index })}
              >
                ✕
              </button>
              {itemErrors.get(index) ? (
                <span className="text-xs text-rose-300">{itemErrors.get(index)}</span>
              ) : null}
            </li>
          );
        })}
      </ol>
      {errors.get('languages') ? (
        <p className="mt-1 text-xs text-rose-300">{errors.get('languages')}</p>
      ) : null}
      <label className="mt-2 block text-xs">
        Añadir idioma
        <select
          className={INPUT}
          data-field="languages.add"
          value=""
          disabled={available.length === 0 || languages.length >= LIST_MAX.languages}
          onChange={(event) => {
            if (event.target.value)
              onChange({ type: 'addLanguage', language: event.target.value as LanguageId });
          }}
        >
          <option value="">—</option>
          {available.map((language) => (
            <option key={language.id} value={language.id}>
              {language.name}
            </option>
          ))}
        </select>
      </label>
    </fieldset>
  );
}
