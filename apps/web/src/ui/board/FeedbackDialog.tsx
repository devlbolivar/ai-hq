import { useEffect, useId, useRef, useState } from 'react';
import { TASK_LIMITS } from '@ai-hq/domain';
import { BUTTON, INPUT, PRIMARY_BUTTON } from '../brandKit/styles';
import { TaskDialog } from './TaskDialog';

/** "Pedir cambios": a required feedback (1–1000) for the reviewed version (FR-024, US3-5). */
export function FeedbackDialog({
  pending,
  failure,
  onSend,
  onClose,
}: {
  pending: boolean;
  failure: string | null;
  onSend(feedback: string): void;
  onClose(): void;
}) {
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState('');
  const [required, setRequired] = useState(false);
  useEffect(() => field.current?.focus(), []);

  const send = () => {
    if (text.trim() === '') {
      setRequired(true);
      field.current?.focus();
      return;
    }
    onSend(text);
  };

  return (
    <TaskDialog title="Pedir cambios" onClose={onClose} className="w-[32rem]">
      <label htmlFor={id} className="mt-3 block text-sm text-slate-200">
        Feedback
      </label>
      <textarea
        id={id}
        ref={field}
        rows={4}
        className={INPUT}
        value={text}
        maxLength={TASK_LIMITS.feedback}
        aria-invalid={required ? true : undefined}
        onChange={(e) => {
          setText(e.target.value);
          setRequired(false);
        }}
      />
      <p className="text-right text-xs text-slate-400">
        {text.length}/{TASK_LIMITS.feedback}
      </p>
      {required ? <p className="text-xs text-rose-300">El feedback es obligatorio</p> : null}
      {failure ? (
        <p role="alert" className="mt-2 text-sm text-rose-300">
          {failure}
        </p>
      ) : null}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className={BUTTON} onClick={onClose}>
          Cancelar
        </button>
        <button type="button" className={PRIMARY_BUTTON} disabled={pending} onClick={send}>
          Enviar
        </button>
      </div>
    </TaskDialog>
  );
}
