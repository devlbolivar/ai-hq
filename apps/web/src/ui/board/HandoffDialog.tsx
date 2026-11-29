import { useId, useState } from 'react';
import { useStore } from 'zustand';
import { TASK_LIMITS, busyAgents } from '@ai-hq/domain';
import { useContentTasks, useTaskCommand, type TaskEnvelope } from '../../api/contentTasks';
import type { OfficeStore } from '../../state/store';
import { BUTTON, INPUT, PRIMARY_BUTTON } from '../brandKit/styles';
import { AgentPicker } from './AgentPicker';
import { TaskDialog } from './TaskDialog';
import { failureMessage } from './useAssignTask';

/** "Pasar a…" from the review: another free agent starts from the reviewed version (FR-027). */
export function HandoffDialog({
  store,
  envelope,
  onClose,
}: {
  store: OfficeStore;
  envelope: TaskEnvelope;
  onClose(): void;
}) {
  const id = useId();
  const team = useStore(store, (s) => s.team);
  const { data } = useContentTasks();
  const handoff = useTaskCommand('handoff');
  const [agentId, setAgentId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  const busy = busyAgents(data?.map((e) => e.task) ?? []);

  const submit = async () => {
    if (!agentId) return;
    const result = await handoff.mutateAsync({
      taskId: envelope.task.id,
      revision: envelope.revision,
      body: { toAgentId: agentId, note },
    });
    if (result.ok) onClose();
    else setFailure(failureMessage(result));
  };

  return (
    <TaskDialog title="Pasar a…" onClose={onClose} className="w-[28rem]">
      <AgentPicker
        agents={team}
        busy={busy}
        exclude={envelope.task.assigneeId}
        value={agentId}
        onChange={setAgentId}
      />
      <label htmlFor={id} className="mt-3 block text-sm text-slate-200">
        Nota
      </label>
      <textarea
        id={id}
        rows={3}
        className={INPUT}
        value={note}
        maxLength={TASK_LIMITS.note}
        onChange={(e) => setNote(e.target.value)}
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
          disabled={agentId === null || handoff.isPending}
          onClick={() => void submit()}
        >
          Pasar
        </button>
      </div>
    </TaskDialog>
  );
}
