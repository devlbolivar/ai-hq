import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { STATUS_LABELS, availableMoves, type ContentTask, type TaskStatus } from '@ai-hq/domain';
import { moveLabel } from './moves';

/** "Mover…" on a card: the keyboard equivalent of dragging it (US4-5, FR-032). */
export function MoveMenu({
  task,
  onMove,
}: {
  task: ContentTask;
  onMove(target: TaskStatus): void;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const menu = useRef<HTMLUListElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const moves = availableMoves(task);

  useEffect(() => {
    if (open) menu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, [open]);
  if (moves.length === 0) return null;

  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    // Closed, the office keeps its shortcuts (B, N…); open, it must not see the menu keys.
    if (!open) return;
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const items = [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
      const at = items.indexOf(document.activeElement as HTMLElement);
      const next = (at + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items[next]?.focus();
    }
  };

  return (
    <div className="relative z-10" onKeyDown={onKeyDown}>
      <button
        ref={button}
        type="button"
        aria-label={`Mover «${task.title}»…`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((o) => !o)}
        className="rounded border border-slate-600 px-1.5 text-xs text-slate-300 hover:bg-slate-700 focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:outline-none"
      >
        Mover…
      </button>
      {open ? (
        <ul
          ref={menu}
          id={id}
          role="menu"
          aria-label={`Mover «${task.title}»`}
          className="absolute right-0 mt-1 w-56 rounded-md border border-slate-600 bg-slate-800 py-1 text-sm shadow-xl"
        >
          {moves.map((target) => (
            <li key={target} role="none">
              <button
                type="button"
                role="menuitem"
                className="block w-full px-3 py-1 text-left hover:bg-slate-700 focus:bg-slate-700 focus:outline-none"
                onClick={() => {
                  setOpen(false);
                  onMove(target);
                }}
              >
                {moveLabel(task.status, target, STATUS_LABELS[target])}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
