import type { ReactNode } from 'react';
import { sortCards, type ContentTask } from '@ai-hq/domain';

export interface ColumnProps {
  readonly name: string;
  readonly tasks: readonly ContentTask[];
  renderCard(task: ContentTask): ReactNode;
}

/** A board column: its name with the count and its cards in FR-029 order, scrolling on its own. */
export function Column({ name, tasks, renderCard }: ColumnProps) {
  const label = `${name} (${tasks.length})`;
  return (
    <div className="flex w-52 shrink-0 flex-col rounded-md bg-slate-800/70">
      <h3 aria-hidden="true" className="px-2 py-1 text-xs font-semibold text-slate-300">
        {name} <span className="text-slate-500">({tasks.length})</span>
      </h3>
      <ul aria-label={label} className="min-h-0 flex-1 overflow-y-auto px-1 pb-1">
        {sortCards(tasks).map(renderCard)}
      </ul>
    </div>
  );
}
