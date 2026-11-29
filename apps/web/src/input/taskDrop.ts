import type { Point } from '@ai-hq/domain';

/** What the canvas needs to take a dragged task card (004, FR-011, research R7). */
export interface TaskDropActions {
  /** Id of the card being dragged from the board, or null for any other drag. */
  draggedTaskId(): string | null;
  /** Agent under a canvas-host point. */
  agentAt(point: Point): string | null;
  setDropTarget(agentId: string | null): void;
  endDrag(): void;
  dropTask(taskId: string, agentId: string): void;
}

/**
 * Native drag and drop on the canvas host: over a character the drop is accepted and the agent is
 * the target; dropping there assigns the card, anywhere else changes nothing. Returns a detach.
 */
export function attachTaskDrop(host: HTMLElement, actions: TaskDropActions): () => void {
  const pointOf = (event: DragEvent): Point => {
    const origin = host.getBoundingClientRect();
    return { x: event.clientX - origin.left, y: event.clientY - origin.top };
  };

  const onOver = (event: DragEvent) => {
    if (actions.draggedTaskId() === null) return;
    const agentId = actions.agentAt(pointOf(event));
    actions.setDropTarget(agentId);
    if (agentId === null) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
  };
  const onLeave = () => {
    if (actions.draggedTaskId() !== null) actions.setDropTarget(null);
  };
  const onDrop = (event: DragEvent) => {
    const taskId = actions.draggedTaskId();
    if (taskId === null) return;
    event.preventDefault();
    const agentId = actions.agentAt(pointOf(event));
    actions.endDrag();
    if (agentId !== null) actions.dropTask(taskId, agentId);
  };

  host.addEventListener('dragover', onOver);
  host.addEventListener('dragleave', onLeave);
  host.addEventListener('drop', onDrop);
  return () => {
    host.removeEventListener('dragover', onOver);
    host.removeEventListener('dragleave', onLeave);
    host.removeEventListener('drop', onDrop);
  };
}
