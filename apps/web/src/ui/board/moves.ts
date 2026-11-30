import { useCallback } from 'react';
import { availableMoves, canStartRound, type TaskStatus } from '@ai-hq/domain';
import { useTaskCommand, type TaskEnvelope } from '../../api/contentTasks';
import type { OfficeStore, TaskAction } from '../../state/store';
import { failureMessage } from './useAssignTask';

/** Why a card cannot go to `target` (ui-contract "Arrastrar y soltar"). */
const INVALID: Readonly<Record<TaskStatus, string>> = {
  idea: 'Solo una tarea en Brief vuelve a Idea',
  brief: 'Solo una tarea en Idea pasa a Brief',
  drafting: 'Una tarea solo pasa a Redactando desde Brief o En revisión',
  review: 'Solo el agente pasa una tarea a En revisión',
  approved: 'Una tarea solo se aprueba desde En revisión',
  scheduled: 'Una tarea solo se programa desde Aprobada',
  published: 'Una tarea solo se publica desde Aprobada o Programada',
  rejected: 'Una tarea solo se rechaza desde En revisión',
};

export function invalidMoveMessage(target: TaskStatus): string {
  return INVALID[target];
}

/** The dialog of the move `from → to` (same as its button, FR-031); approve is handled apart. */
function actionOf(from: TaskStatus, to: TaskStatus): TaskAction {
  if (from === 'brief' && to === 'drafting') return 'assign';
  if (to === 'idea' || to === 'brief') return 'edit';
  if (to === 'drafting') return 'changes';
  if (to === 'rejected') return 'reject';
  if (to === 'scheduled') return 'schedule';
  if (to === 'published') return 'publish';
  return from === 'scheduled' ? 'unschedule' : 'approve';
}

/** Moves a card to a status column or through "Mover…" (US4): the same actions as the buttons. */
export function useMoveTask(
  store: OfficeStore,
): (envelope: TaskEnvelope, target: TaskStatus) => void {
  const approve = useTaskCommand('approve');
  const approveAsync = approve.mutateAsync;
  return useCallback(
    (envelope, target) => {
      const { task } = envelope;
      if (target === task.status) return;
      if (!availableMoves(task).includes(target)) {
        store.getState().showTaskNotice({ message: invalidMoveMessage(target) });
        return;
      }
      const action = actionOf(task.status, target);
      // FR-026: at the version or size limit a new round is refused on every path.
      const blockedRound = action === 'changes' ? canStartRound(task) : null;
      if (blockedRound) {
        store.getState().showTaskNotice({ message: blockedRound.message });
        return;
      }
      const violations = task.outputs.at(-1)?.violations.length ?? 0;
      if (action === 'approve' && violations === 0) {
        void approveAsync({
          taskId: task.id,
          revision: envelope.revision,
          body: { confirmViolations: false },
        }).then((result) => {
          if (!result.ok) store.getState().showTaskNotice({ message: failureMessage(result) });
        });
        return;
      }
      store.getState().openTaskDetail(task.id, action);
    },
    [approveAsync, store],
  );
}

/** Menu label of a move (the drafting target means assigning from Brief). */
export function moveLabel(from: TaskStatus, to: TaskStatus, label: string): string {
  if (from === 'brief' && to === 'drafting') return 'Asignar a…';
  if (from === 'review' && to === 'drafting') return `${label} (pedir cambios)`;
  return label;
}
