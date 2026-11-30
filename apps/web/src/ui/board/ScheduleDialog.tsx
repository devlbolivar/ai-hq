import { useId, useState } from 'react';
import { BUTTON, INPUT, PRIMARY_BUTTON } from '../brandKit/styles';
import { TaskDialog } from './TaskDialog';

/** Date (today or later, local) and optional time of a scheduled task (FR-036, US5-4/5). */
export function ScheduleDialog({
  title,
  today,
  initial,
  pending,
  failure,
  onSubmit,
  onClose,
}: {
  title: string;
  today: string;
  initial: { date: string; time: string | null } | null;
  pending: boolean;
  failure: string | null;
  onSubmit(date: string, time: string | null): void;
  onClose(): void;
}) {
  const id = useId();
  const [date, setDate] = useState(initial?.date ?? today);
  const [time, setTime] = useState(initial?.time ?? '');
  return (
    <TaskDialog title={title} onClose={onClose} className="w-[24rem]">
      <label htmlFor={`${id}-date`} className="mt-3 block text-sm text-slate-200">
        Fecha
      </label>
      <input
        id={`${id}-date`}
        type="date"
        min={today}
        className={INPUT}
        value={date}
        onChange={(e) => setDate(e.target.value)}
      />
      <label htmlFor={`${id}-time`} className="mt-2 block text-sm text-slate-200">
        Hora (opcional)
      </label>
      <input
        id={`${id}-time`}
        type="time"
        className={INPUT}
        value={time}
        onChange={(e) => setTime(e.target.value)}
      />
      {failure ? (
        <p role="alert" className="mt-2 text-sm text-rose-300">
          {failure}
        </p>
      ) : null}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className={BUTTON} onClick={onClose}>
          Cancelar
        </button>
        <button
          type="button"
          className={PRIMARY_BUTTON}
          disabled={pending || date === ''}
          onClick={() => onSubmit(date, time === '' ? null : time)}
        >
          Programar
        </button>
      </div>
    </TaskDialog>
  );
}
