import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import {
  TASKS_QUERY_KEY,
  useTaskCommand,
  type TaskEnvelope,
  type TaskFailure,
} from '../../api/contentTasks';
import type { OfficeStore } from '../../state/store';

/** Text of a failed task action for the board notice (reason and, when blocked, what is missing). */
export function failureMessage(failure: TaskFailure): string {
  if (failure.kind === 'invalid') return failure.issues.map((i) => i.message).join(' ');
  if (failure.kind === 'blocked' && failure.missing.length > 0) {
    return `${failure.message}: ${failure.missing.join(', ')}`;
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
