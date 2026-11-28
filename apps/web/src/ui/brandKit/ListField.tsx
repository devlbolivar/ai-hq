import { useId } from 'react';
import { BUTTON, INPUT } from './styles';

export interface ListFieldProps {
  /** Accessible name of the group ("Pilares de contenido"). */
  readonly label: string;
  /** Name of one item ("Pilar" → "Pilar 1", "Quitar Pilar 1"). */
  readonly itemLabel: string;
  readonly addLabel: string;
  /** Brand kit path of the list ("pillars", "voice.doExamples"); items get `data-field="path.i"`. */
  readonly path: string;
  readonly items: readonly string[];
  readonly max: number;
  readonly maxLength: number;
  readonly multiline?: boolean;
  /** Error and warning texts by item index. */
  readonly errors?: ReadonlyMap<number, string>;
  readonly warnings?: ReadonlyMap<number, string>;
  /** Error of the list itself (too many items), linked to its add button. */
  readonly listError?: string | undefined;
  onChange(index: number, value: string): void;
  onAdd(): void;
  onRemove(index: number): void;
  onMove(index: number, delta: -1 | 1): void;
}

const SMALL_BUTTON = `${BUTTON} px-2 py-1 text-xs`;

/** Ordered list of texts with add, remove and up/down buttons (FR-003, research R12). */
export function ListField(props: ListFieldProps) {
  const { label, itemLabel, addLabel, path, items, max, maxLength, multiline = false } = props;
  const id = useId();

  return (
    <fieldset className="mt-3">
      <legend className="text-sm font-medium text-slate-200">{label}</legend>
      <ol className="mt-1 space-y-2">
        {items.map((value, index) => {
          const name = `${itemLabel} ${index + 1}`;
          const error = props.errors?.get(index);
          const warning = props.warnings?.get(index);
          const counterId = `${id}-${index}-count`;
          const errorId = `${id}-${index}-error`;
          const warningId = `${id}-${index}-warning`;
          const describedBy = [counterId, error ? errorId : null, warning ? warningId : null]
            .filter(Boolean)
            .join(' ');
          const fieldProps = {
            'aria-label': name,
            'aria-invalid': error ? true : undefined,
            'aria-describedby': describedBy,
            'data-field': `${path}.${index}`,
            value,
            className: INPUT,
            onChange: (event: { target: { value: string } }) =>
              props.onChange(index, event.target.value),
          };
          return (
            <li key={index}>
              <div className="flex items-start gap-1">
                <div className="flex-1">
                  {multiline || value.includes('\n') ? (
                    <textarea rows={2} {...fieldProps} />
                  ) : (
                    <input type="text" {...fieldProps} />
                  )}
                </div>
                <button
                  type="button"
                  className={SMALL_BUTTON}
                  aria-label={`Subir ${name}`}
                  disabled={index === 0}
                  onClick={() => props.onMove(index, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className={SMALL_BUTTON}
                  aria-label={`Bajar ${name}`}
                  disabled={index === items.length - 1}
                  onClick={() => props.onMove(index, 1)}
                >
                  ↓
                </button>
                <button
                  type="button"
                  className={SMALL_BUTTON}
                  aria-label={`Quitar ${name}`}
                  onClick={() => props.onRemove(index)}
                >
                  ✕
                </button>
              </div>
              <p id={counterId} className="mt-0.5 text-right text-xs text-slate-400">
                {value.length}/{maxLength}
              </p>
              {error ? (
                <p id={errorId} className="text-xs text-rose-300">
                  {error}
                </p>
              ) : null}
              {warning ? (
                <p id={warningId} className="text-xs text-amber-300">
                  {warning}
                </p>
              ) : null}
            </li>
          );
        })}
      </ol>
      {props.listError ? (
        <p id={`${id}-list-error`} className="mt-1 text-xs text-rose-300">
          {props.listError}
        </p>
      ) : null}
      <button
        type="button"
        className={`${SMALL_BUTTON} mt-2`}
        aria-describedby={props.listError ? `${id}-list-error` : undefined}
        data-field={`${path}.add`}
        disabled={items.length >= max}
        onClick={props.onAdd}
      >
        {addLabel}
      </button>
    </fieldset>
  );
}
