import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConfirmDialog } from '../../../src/ui/brandKit/ConfirmDialog';

afterEach(cleanup);

function setup(detail?: string) {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  const parentKeyDown = vi.fn();
  render(
    <div onKeyDown={parentKeyDown}>
      <ConfirmDialog
        message="¿Descartar los cambios sin guardar?"
        detail={detail}
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    </div>,
  );
  return { onConfirm, onCancel, parentKeyDown, user: userEvent.setup() };
}

describe('ConfirmDialog (ui-contract "Confirmación")', () => {
  it('is an alertdialog named by its question, with an optional detail', () => {
    setup('Hay cambios sin guardar en el formulario que se descartarán.');
    const dialog = screen.getByRole('alertdialog', { name: '¿Descartar los cambios sin guardar?' });
    expect(dialog).toBeTruthy();
    expect(
      screen.getByText('Hay cambios sin guardar en el formulario que se descartarán.'),
    ).toBeTruthy();
  });

  it('starts with the focus on "Cancelar" (the safe choice)', () => {
    setup();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancelar' }));
  });

  it('"Confirmar" confirms and "Cancelar" cancels', async () => {
    const { onConfirm, onCancel, user } = setup();
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('Esc cancels only the confirmation: the key does not reach the dialog behind it', async () => {
    const { onConfirm, onCancel, parentKeyDown, user } = setup();
    await user.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(parentKeyDown).not.toHaveBeenCalled();
  });
});
