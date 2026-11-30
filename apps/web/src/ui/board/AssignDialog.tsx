import { useState } from 'react';
import { useStore } from 'zustand';
import { busyAgents } from '@ai-hq/domain';
import { useContentTasks, useTaskCommand, type TaskEnvelope } from '../../api/contentTasks';
import type { OfficeStore } from '../../state/store';
import { BUTTON, PRIMARY_BUTTON } from '../brandKit/styles';
import { AgentPicker } from './AgentPicker';
import { TaskDialog } from './TaskDialog';
import { failureMessage } from './useAssignTask';

/** "Asignar a…" from the detail or the move menu (US2, FR-011, FR-032). */
export function AssignDialog({
  store,
  envelope,
  onClose,
}: {
  store: OfficeStore;
  envelope: TaskEnvelope;
  onClose(): void;
}) {
  const team = useStore(store, (s) => s.team);
  const { data } = useContentTasks();
  const assign = useTaskCommand('assign');
  const [agentId, setAgentId] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const busy = busyAgents(data?.map((e) => e.task) ?? []);

  const submit = async () => {
    if (!agentId) return;
    setFailure(null);
    const result = await assign.mutateAsync({
      taskId: envelope.task.id,
      revision: envelope.revision,
      body: { agentId },
    });
    if (result.ok) onClose();
    else setFailure(failureMessage(result));
  };

  return (
    <TaskDialog title="Asignar a…" onClose={onClose} className="w-[28rem]">
      <AgentPicker agents={team} busy={busy} value={agentId} onChange={setAgentId} />
      {failure ? (
        <p role="alert" className="mt-3 text-sm text-rose-300">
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
          disabled={agentId === null || assign.isPending}
          onClick={() => void submit()}
        >
          Asignar
        </button>
      </div>
    </TaskDialog>
  );
}
