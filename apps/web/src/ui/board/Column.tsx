import type { DragEvent, ReactNode } from 'react';
import { sortCards, type ContentTask } from '@ai-hq/domain';

export interface ColumnProps {
  readonly name: string;
  readonly tasks: readonly ContentTask[];
  renderCard(task: ContentTask): ReactNode;
  /** Status view only: whether the dragged card can move here (outline), and the drop. */
  readonly dropValid?: boolean;
  onDrop?(): void;
}

/** A board column: its name with the count and its cards in FR-029 order, scrolling on its own. */
export function Column({ name, tasks, renderCard, dropValid = false, onDrop }: ColumnProps) {
  const label = `${name} (${tasks.length})`;
  const target = onDrop
    ? {
        onDragOver: (event: DragEvent<HTMLDivElement>) => event.preventDefault(),
        onDrop: (event: DragEvent<HTMLDivElement>) => {
          event.preventDefault();
          onDrop();
        },
      }
    : {};
  return (
    <div
      {...target}
      data-drop={dropValid ? 'valid' : undefined}
      className={`flex w-52 shrink-0 flex-col rounded-md bg-slate-800/70 ${dropValid ? 'outline-2 outline-sky-400' : ''}`}
    >
      <h3 aria-hidden="true" className="px-2 py-1 text-xs font-semibold text-slate-300">
        {name} <span className="text-slate-500">({tasks.length})</span>
      </h3>
      <ul aria-label={label} className="min-h-0 flex-1 overflow-y-auto px-1 pb-1">
        {sortCards(tasks).map(renderCard)}
      </ul>
    </div>
  );
}
