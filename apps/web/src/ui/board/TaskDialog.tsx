import { useId, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { DIALOG } from '../brandKit/styles';

export interface TaskDialogProps {
  readonly title: string;
  /** `alertdialog` for confirmations (approve with violations, reject, delete). */
  readonly role?: 'dialog' | 'alertdialog';
  readonly className?: string;
  onClose(): void;
  readonly children: ReactNode;
}

/**
 * Modal `<dialog>` of the board (ui-contract "Detalle y revisión"): `Esc` closes only this dialog
 * (a nested one stops the key), keys never reach the office, and the focus goes back on close.
 */
export function TaskDialog({
  title,
  role = 'dialog',
  className = '',
  onClose,
  children,
}: TaskDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const close = useRef(onClose);
  close.current = onClose;

  useLayoutEffect(() => {
    const opener = document.activeElement;
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    // Keys (Esc) must reach this dialog even before a control inside takes the focus.
    if (dialog && !dialog.contains(document.activeElement)) dialog.focus();
    return () => {
      if (dialog?.open) dialog.close();
      queueMicrotask(() => {
        if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
      });
    };
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLDialogElement>) => {
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      close.current();
    }
  };

  return (
    <dialog
      ref={ref}
      role={role === 'alertdialog' ? 'alertdialog' : undefined}
      aria-labelledby={`${id}-title`}
      tabIndex={-1}
      data-ui-control
      onKeyDown={onKeyDown}
      onCancel={(event) => {
        event.preventDefault();
        close.current();
      }}
      className={`${DIALOG} max-h-[90vh] overflow-y-auto ${className}`}
    >
      <h2 id={`${id}-title`} className="text-lg font-semibold">
        {title}
      </h2>
      {children}
    </dialog>
  );
}
