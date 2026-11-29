import { useId, useState } from 'react';
import { TASK_LIMITS } from '@ai-hq/domain';
import { BUTTON, INPUT, PRIMARY_BUTTON } from '../brandKit/styles';
import { TaskDialog } from './TaskDialog';

/** An absolute http(s) URL (FR-002); the server checks it again. */
function isWebUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

/** "Marcar publicada" with an optional link (FR-037, US5-6–US5-8). */
export function PublishDialog({
  pending,
  failure,
  onSubmit,
  onClose,
}: {
  pending: boolean;
  failure: string | null;
  onSubmit(url: string | null): void;
  onClose(): void;
}) {
  const id = useId();
  const [url, setUrl] = useState('');
  const [invalid, setInvalid] = useState(false);
  const submit = () => {
    const value = url.trim();
    if (value !== '' && !isWebUrl(value)) return setInvalid(true);
    onSubmit(value === '' ? null : value);
  };
  return (
    <TaskDialog title="Marcar publicada" onClose={onClose} className="w-[28rem]">
      <label htmlFor={id} className="mt-3 block text-sm text-slate-200">
        Link de la publicación (opcional)
      </label>
      <input
        id={id}
        type="text"
        inputMode="url"
        className={INPUT}
        value={url}
        maxLength={TASK_LIMITS.url}
        aria-invalid={invalid ? true : undefined}
        onChange={(e) => {
          setUrl(e.target.value);
          setInvalid(false);
        }}
      />
      {invalid ? (
        <p className="text-xs text-rose-300">El link debe empezar por http:// o https://</p>
      ) : null}
      {failure ? (
        <p role="alert" className="mt-2 text-sm text-rose-300">
          {failure}
        </p>
      ) : null}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className={BUTTON} onClick={onClose}>
          Cancelar
        </button>
        <button type="button" className={PRIMARY_BUTTON} disabled={pending} onClick={submit}>
          Marcar publicada
        </button>
      </div>
    </TaskDialog>
  );
}
