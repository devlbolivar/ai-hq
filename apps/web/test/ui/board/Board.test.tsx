import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import userEvent from '@testing-library/user-event';
import { createOfficeStore } from '../../../src/state/store';
import { Board } from '../../../src/ui/board/Board';
import { BoardToggle } from '../../../src/ui/board/BoardToggle';
import { makeTask } from '../../fixtures/contentTasks';
import { fakeTaskServer } from '../../msw/contentTasks';
import { server } from '../../msw/server';
import { renderWithClient } from '../../renderWithClient';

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
    renderWithClient(<Board store={newStore()} />);
    expect(screen.queryByRole('region', { name: 'Tablero de contenido' })).toBeNull();
  });

  it('shows the 8 empty status columns in order, the view radios and "Nueva tarea"', () => {
    const store = newStore();
    store.getState().toggleBoard();
    renderWithClient(<Board store={store} />);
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
    renderWithClient(<Board store={store} />);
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
    renderWithClient(<Board store={store} />);
    await userEvent.click(screen.getByRole('button', { name: 'Nueva tarea' }));
    expect(store.getState().taskDialog).toEqual({ kind: 'new' });
  });

  it('follows the store when the board opens or closes elsewhere (B key)', () => {
    const store = newStore();
    renderWithClient(<Board store={store} />);
    act(() => store.getState().toggleBoard());
    expect(screen.getByRole('region', { name: 'Tablero de contenido' })).toBeTruthy();
    act(() => store.getState().toggleBoard());
    expect(screen.queryByRole('region', { name: 'Tablero de contenido' })).toBeNull();
  });

  it('is a UI control laid out in the bottom 40 % between the side panels (FR-028)', () => {
    const store = newStore();
    store.getState().toggleBoard();
    renderWithClient(<Board store={store} />);
    const region = screen.getByRole('region', { name: 'Tablero de contenido' });
    expect(region.hasAttribute('data-ui-control')).toBe(true);
    // Team panel: left-4 w-64 (and debug toggle below it); right column (agent panel w-64,
    // brand kit column w-72, "Recentrar"): right-4. The board keeps clear of both sides.
    for (const name of ['bottom-0', 'h-[40vh]', 'min-h-[240px]', 'left-[18rem]', 'right-[20rem]']) {
      expect(region.className).toContain(name);
    }
  });
});

describe('Board with tasks (US1, FR-029, FR-030)', () => {
  const openBoard = () => {
    const store = newStore();
    store.getState().toggleBoard();
    renderWithClient(<Board store={store} />);
    return store;
  };

  it('puts each task in the column of its status', async () => {
    fakeTaskServer([
      makeTask('idea', { id: 'i', title: 'Ideas de verano' }),
      makeTask('brief', { id: 'b', title: 'Reel de lanzamiento' }),
      makeTask('review', { id: 'r', title: 'Carrusel de recetas', format: 'carousel' }),
    ]);
    openBoard();
    const idea = await screen.findByRole('list', { name: 'Idea (1)' });
    expect(within(idea).getByRole('button', { name: 'Ideas de verano' })).toBeTruthy();
    const brief = screen.getByRole('list', { name: 'Brief (1)' });
    expect(within(brief).getByRole('button', { name: 'Reel de lanzamiento' })).toBeTruthy();
    expect(screen.getByRole('list', { name: 'En revisión (1)' })).toBeTruthy();
    expect(screen.getByRole('list', { name: 'Redactando (0)' })).toBeTruthy();
  });

  it('"Por red" shows the 5 network columns with the status on each card (US1-6)', async () => {
    fakeTaskServer([
      makeTask('brief', { id: 'a', title: 'Hilo', platform: 'x', format: 'thread' }),
      makeTask('review', { id: 'b', title: 'Reel' }),
    ]);
    const store = openBoard();
    await screen.findByRole('list', { name: 'Brief (1)' });
    act(() => store.getState().setBoardView('network'));
    const x = screen.getByRole('list', { name: 'X (1)' });
    expect(within(x).getByText('Brief')).toBeTruthy();
    const instagram = screen.getByRole('list', { name: 'Instagram (1)' });
    expect(within(instagram).getByText('En revisión')).toBeTruthy();
  });

  it('clicking a card opens its detail', async () => {
    fakeTaskServer([makeTask('brief', { id: 'b', title: 'Reel de lanzamiento' })]);
    const store = openBoard();
    await userEvent.click(await screen.findByRole('button', { name: 'Reel de lanzamiento' }));
    expect(store.getState().taskDialog).toEqual({ kind: 'detail', taskId: 'b' });
  });

  it('dragging a card marks it in the store until the drag ends (FR-011)', async () => {
    fakeTaskServer([makeTask('brief', { id: 'b', title: 'Reel de lanzamiento' })]);
    const store = openBoard();
    const button = await screen.findByRole('button', { name: 'Reel de lanzamiento' });
    const card = button.closest('li')!;
    const { fireEvent } = await import('@testing-library/react');
    fireEvent.dragStart(card, { dataTransfer: { setData: () => {}, effectAllowed: '' } });
    expect(store.getState().dragTaskId).toBe('b');
    fireEvent.dragEnd(card);
    expect(store.getState().dragTaskId).toBeNull();
  });

  it('is empty on the first run, with no example task (US1-1)', async () => {
    openBoard();
    await waitFor(() => expect(screen.getAllByRole('list')).toHaveLength(8));
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
    expect(screen.getAllByRole('list')).toHaveLength(8);
  });

  it('says when the tasks cannot be read and retries on demand', async () => {
    let fail = true;
    server.use(
      http.get('/api/tasks', () =>
        fail
          ? HttpResponse.json({ error: 'read_failed' }, { status: 500 })
          : HttpResponse.json({ tasks: [] }),
      ),
    );
    openBoard();
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('No se pudieron leer las tareas');
    fail = false;
    await userEvent.click(within(alert).getByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('a failed save shows "No se pudo guardar" with "Reintentar" (spec, "Fallo al guardar")', async () => {
    const store = openBoard();
    let retried = 0;
    act(() =>
      store.getState().showTaskNotice({
        message: 'No se pudo guardar',
        retry: () => {
          retried += 1;
        },
      }),
    );
    const notice = await screen.findByRole('alert');
    expect(notice.textContent).toContain('No se pudo guardar');
    await userEvent.click(within(notice).getByRole('button', { name: 'Reintentar' }));
    expect(retried).toBe(1);
    expect(store.getState().taskNotice).toBeNull();
  });

  it('a rejection notice has no retry and can be dismissed', async () => {
    const store = openBoard();
    act(() =>
      store.getState().showTaskNotice({ message: 'Una tarea solo se aprueba desde En revisión' }),
    );
    const notice = await screen.findByRole('alert');
    expect(within(notice).queryByRole('button', { name: 'Reintentar' })).toBeNull();
    await userEvent.click(within(notice).getByRole('button', { name: 'Cerrar aviso' }));
    expect(store.getState().taskNotice).toBeNull();
  });
});
