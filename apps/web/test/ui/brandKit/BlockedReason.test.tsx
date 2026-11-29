import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BlockedReason, type BlockedReasonProps } from '../../../src/ui/brandKit/BlockedReason';

afterEach(cleanup);

function setup(props: Partial<BlockedReasonProps> & Pick<BlockedReasonProps, 'view'>) {
  const actions = { onComplete: vi.fn(), onRetry: vi.fn(), onFix: vi.fn() };
  render(<BlockedReason {...actions} {...props} />);
  return { ...actions, user: userEvent.setup() };
}

const buttons = () => screen.queryAllByRole('button').map((b) => b.textContent);

describe('BlockedReason (ui-contract, state table)', () => {
  it('loading: a text without actions', () => {
    setup({ view: { status: 'loading' } });
    expect(screen.getByText('Cargando brand kit…')).toBeTruthy();
    expect(buttons()).toEqual([]);
  });

  it.each([
    ['missing', 'Generación bloqueada: crea tu brand kit'],
    ['incomplete', 'Generación bloqueada: completa el brand kit'],
  ] as const)(
    '%s: text, collapsed list of what is missing and "Completar brand kit"',
    async (status, text) => {
      const { onComplete, user } = setup({
        view: { status, missing: ['Nicho', 'Pilares de contenido'] },
      });
      expect(screen.getByText(text)).toBeTruthy();
      const group = screen.getByRole('group', { name: 'Qué falta' });
      expect(group.tagName).toBe('DETAILS');
      expect((group as HTMLDetailsElement).open).toBe(false);
      expect(within(group).getByText('Qué falta (2)')).toBeTruthy();
      expect(
        within(within(group).getByRole('list', { hidden: true }))
          .getAllByRole('listitem', { hidden: true })
          .map((li) => li.textContent),
      ).toEqual(['Nicho', 'Pilares de contenido']);
      await user.click(screen.getByRole('button', { name: 'Completar brand kit' }));
      expect(onComplete).toHaveBeenCalledTimes(1);
    },
  );

  it('invalid: the errors, "Corregir brand kit" and the import slot', async () => {
    const { onFix, user } = setup({
      view: { status: 'invalid', errors: ['El brand kit guardado no está en forma canónica'] },
      importAction: <button type="button">Importar JSON</button>,
    });
    expect(
      screen.getByText('Generación bloqueada: el brand kit guardado no es válido'),
    ).toBeTruthy();
    expect(screen.getByText('El brand kit guardado no está en forma canónica')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Corregir brand kit' }));
    expect(onFix).toHaveBeenCalledTimes(1);
    expect(buttons()).toEqual(['Corregir brand kit', 'Importar JSON']);
  });

  it('read_error: "Reintentar" without a list of what is missing', async () => {
    const { onRetry, user } = setup({ view: { status: 'read_error' } });
    expect(screen.getByText('Generación bloqueada: no se pudo cargar el brand kit')).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Qué falta' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
