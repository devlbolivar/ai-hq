import { useEffect, useId, useRef, type KeyboardEvent } from 'react';
import { BUTTON, DIALOG, PRIMARY_BUTTON } from './styles';

interface ConfirmDialogProps {
  readonly message: string;
  readonly detail?: string | undefined;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}

/**
 * Modal confirmation on top of the brand kit form (ui-contract "Confirmación"). `Esc` cancels only
 * this dialog: the key never reaches the dialog behind it.
 */
export function ConfirmDialog({ message, detail, onConfirm, onCancel }: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    cancelRef.current?.focus();
    return () => {
      if (dialog?.open) dialog.close();
    };
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLDialogElement>) => {
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      onCancel();
    }
  };

  return (
    <dialog
      ref={ref}
      role="alertdialog"
      aria-labelledby={`${id}-message`}
      aria-describedby={detail ? `${id}-detail` : undefined}
      data-ui-control
      onKeyDown={onKeyDown}
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
      className={`${DIALOG} w-[24rem]`}
    >
      <p id={`${id}-message`} className="text-base font-semibold">
        {message}
      </p>
      {detail ? (
        <p id={`${id}-detail`} className="mt-2 text-sm text-amber-200">
          {detail}
        </p>
      ) : null}
      <div className="mt-4 flex justify-end gap-2">
        <button ref={cancelRef} type="button" className={BUTTON} onClick={onCancel}>
          Cancelar
        </button>
        <button type="button" className={PRIMARY_BUTTON} onClick={onConfirm}>
          Confirmar
        </button>
      </div>
    </dialog>
  );
}
