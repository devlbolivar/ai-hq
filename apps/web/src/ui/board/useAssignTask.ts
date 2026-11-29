import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import {
  TASKS_QUERY_KEY,
  useTaskCommand,
  type TaskEnvelope,
  type TaskFailure,
} from '../../api/contentTasks';
import type { OfficeStore } from '../../state/store';

/** The 003 reason of a generation block, as US2-7 names it. */
const BLOCK_REASONS: Readonly<Record<string, string>> = {
  brand_incomplete: 'Brand kit incompleto',
  network_unavailable: 'Red no disponible',
  brand_kit_missing: 'No hay brand kit',
  brand_kit_invalid: 'El brand kit guardado no es válido',
};

/** Text of a failed task action for the board notice (reason and, when blocked, what is missing). */
export function failureMessage(failure: TaskFailure): string {
  if (failure.kind === 'invalid') return failure.issues.map((i) => i.message).join(' ');
  if (failure.kind === 'blocked') {
    const reason = BLOCK_REASONS[failure.reason] ?? failure.message;
    return failure.missing.length > 0 ? `${reason}: ${failure.missing.join(', ')}` : reason;
  }
  return failure.message;
}

/**
 * Assigns a task to an agent (drop on a character or "Asignar a…", US2): rejections show their
 * reason in the board notice without moving anyone; a failed save offers "Reintentar".
 */
export function useAssignTask(
  store: OfficeStore,
): (taskId: string, agentId: string) => Promise<void> {
  const client = useQueryClient();
  const command = useTaskCommand('assign');
  const assign = useCallback(
    async (taskId: string, agentId: string): Promise<void> => {
      const envelope = client
        .getQueryData<TaskEnvelope[]>(TASKS_QUERY_KEY)
        ?.find((e) => e.task.id === taskId);
      if (!envelope) return;
      const result = await command.mutateAsync({
        taskId,
        revision: envelope.revision,
        body: { agentId },
      });
      if (result.ok) return;
      store.getState().showTaskNotice({
        message: failureMessage(result),
        ...(result.kind === 'save_failed' ? { retry: () => void assign(taskId, agentId) } : {}),
      });
    },
    [client, command, store],
  );
  return assign;
}
