import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createOfficeStore } from '../../../src/state/store';
import { Board } from '../../../src/ui/board/Board';
import { BoardToggle } from '../../../src/ui/board/BoardToggle';

afterEach(cleanup);

const newStore = () => createOfficeStore({ viewport: { width: 1280, height: 800 }, paused: true });

const STATUS_COLUMNS = [
  'Idea',
  'Brief',
  'Redactando',
  'En revisión',
  'Aprobada',
  'Programada',
  'Publicada',
  'Rechazada',
];

describe('BoardToggle (ui-contract "Botón y tablero", FR-028)', () => {
  it('is a "Tablero" UI control that reflects and toggles the board', async () => {
    const store = newStore();
    render(<BoardToggle store={store} />);
    const button = screen.getByRole('button', { name: 'Tablero' });
    expect(button.hasAttribute('data-ui-control')).toBe(true);
    expect(button.getAttribute('aria-expanded')).toBe('false');
    await userEvent.click(button);
    expect(store.getState().boardOpen).toBe(true);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    await userEvent.click(button);
    expect(store.getState().boardOpen).toBe(false);
  });
});

describe('Board, empty (ui-contract "Botón y tablero", FR-028, FR-029)', () => {
  it('renders nothing while closed', () => {
    render(<Board store={newStore()} />);
    expect(screen.queryByRole('region', { name: 'Tablero de contenido' })).toBeNull();
  });

  it('shows the 8 empty status columns in order, the view radios and "Nueva tarea"', () => {
    const store = newStore();
    store.getState().toggleBoard();
    render(<Board store={store} />);
    const region = screen.getByRole('region', { name: 'Tablero de contenido' });
    const lists = within(region).getAllByRole('list');
    expect(lists.map((l) => l.getAttribute('aria-label'))).toEqual(
      STATUS_COLUMNS.map((name) => `${name} (0)`),
    );
    const view = within(region).getByRole('radiogroup', { name: 'Vista' });
    expect(within(view).getByRole('radio', { name: 'Por estado' })).toHaveProperty('checked', true);
    expect(within(view).getByRole('radio', { name: 'Por red' })).toHaveProperty('checked', false);
    expect(within(region).getByRole('button', { name: 'Nueva tarea' })).toBeTruthy();
  });

  it('"Por red" shows one column per network', async () => {
    const store = newStore();
    store.getState().toggleBoard();
    render(<Board store={store} />);
    await userEvent.click(screen.getByRole('radio', { name: 'Por red' }));
    expect(store.getState().boardView).toBe('network');
    expect(screen.getAllByRole('list').map((l) => l.getAttribute('aria-label'))).toEqual([
      'Instagram (0)',
      'TikTok (0)',
      'YouTube (0)',
      'LinkedIn (0)',
      'X (0)',
    ]);
  });

  it('"Nueva tarea" opens the new task dialog', async () => {
    const store = newStore();
    store.getState().toggleBoard();
    render(<Board store={store} />);
    await userEvent.click(screen.getByRole('button', { name: 'Nueva tarea' }));
    expect(store.getState().taskDialog).toEqual({ kind: 'new' });
  });

  it('follows the store when the board opens or closes elsewhere (B key)', () => {
    const store = newStore();
    render(<Board store={store} />);
    act(() => store.getState().toggleBoard());
    expect(screen.getByRole('region', { name: 'Tablero de contenido' })).toBeTruthy();
    act(() => store.getState().toggleBoard());
    expect(screen.queryByRole('region', { name: 'Tablero de contenido' })).toBeNull();
  });

  it('is a UI control laid out in the bottom 40 % between the side panels (FR-028)', () => {
    const store = newStore();
    store.getState().toggleBoard();
    render(<Board store={store} />);
    const region = screen.getByRole('region', { name: 'Tablero de contenido' });
    expect(region.hasAttribute('data-ui-control')).toBe(true);
    // Team panel: left-4 w-64 (and debug toggle below it); right column (agent panel w-64,
    // brand kit column w-72, "Recentrar"): right-4. The board keeps clear of both sides.
    for (const name of ['bottom-0', 'h-[40vh]', 'min-h-[240px]', 'left-[18rem]', 'right-[20rem]']) {
      expect(region.className).toContain(name);
    }
  });
});
