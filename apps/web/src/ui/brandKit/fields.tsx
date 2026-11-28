import { useId, type ReactNode } from 'react';
import { BRAND_LIMITS, LANGUAGES, type LanguageId } from '@ai-hq/domain';
import { draftKit, LIST_MAX, type DraftAction, type DraftState } from './draft';
import { itemMessages } from './issues';
import { BUTTON, INPUT } from './styles';

/** Building blocks of the brand kit form (research R12). */

export function CompletenessStatus({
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

export function ListSection({
  error,
  children,
}: {
  error: string | undefined;
  children: ReactNode;
}) {
  return (
    <div>
      {children}
      {error ? <p className="mt-1 text-xs text-rose-300">{error}</p> : null}
    </div>
  );
}

export interface TextFieldProps {
  readonly label: string;
  readonly path: string;
  readonly value: string;
  readonly max: number;
  readonly multiline?: boolean;
  readonly error: string | undefined;
  onChange(value: string): void;
}

export function TextField({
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

export function LinksField({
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

export function LanguagesField({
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
