import { useState } from 'react';
import type { Blocked } from '@ai-hq/domain';
import { useTaskCommand, type TaskEnvelope } from '../../api/contentTasks';
import type { OfficeStore } from '../../state/store';
import { BUTTON } from '../brandKit/styles';
import { failureMessage } from './useAssignTask';

const REASONS: Readonly<Record<Blocked['reason'], string>> = {
  brand_incomplete: 'Bloqueada: brand kit incompleto',
  network_unavailable: 'Bloqueada: red no disponible',
  brand_kit_missing: 'Bloqueada: no hay brand kit',
  brand_kit_invalid: 'Bloqueada: el brand kit guardado no es válido',
  imported: 'Importada mientras se redactaba: pulsa Reintentar',
};

/** A drafting task whose generation check failed (FR-018, FR-041): why, what is missing, retry. */
export function BlockedNotice({ store, envelope }: { store: OfficeStore; envelope: TaskEnvelope }) {
  const retry = useTaskCommand('retry');
  const [failure, setFailure] = useState<string | null>(null);
  const { blocked } = envelope.task;
  if (!blocked) return null;

  const onRetry = async () => {
    setFailure(null);
    const result = await retry.mutateAsync({
      taskId: envelope.task.id,
      revision: envelope.revision,
      body: {},
    });
    if (!result.ok) setFailure(failureMessage(result));
  };

  return (
    <div
      role="alert"
      className="mt-3 rounded-md border border-amber-500/50 bg-amber-950/40 p-3 text-sm"
    >
      <p className="font-semibold text-amber-200">{REASONS[blocked.reason]}</p>
      {blocked.missing.length > 0 ? (
        <ul className="mt-1 list-disc pl-5 text-xs text-slate-200">
          {blocked.missing.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      ) : null}
      {failure ? <p className="mt-1 text-xs text-rose-300">{failure}</p> : null}
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          className={BUTTON}
          disabled={retry.isPending}
          onClick={() => void onRetry()}
        >
          Reintentar
        </button>
        {blocked.reason !== 'imported' ? (
          <button
            type="button"
            className={BUTTON}
            onClick={() => store.getState().openBrandKit('missing')}
          >
            Completar brand kit
          </button>
        ) : null}
      </div>
    </div>
  );
}
