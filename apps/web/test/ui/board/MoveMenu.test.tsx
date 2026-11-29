import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ContentTask } from '@ai-hq/domain';
import { createOfficeStore } from '../../../src/state/store';
import { Board } from '../../../src/ui/board/Board';
import { TaskDetail } from '../../../src/ui/board/TaskDetail';
import { makeTask } from '../../fixtures/contentTasks';
import { fakeTaskServer } from '../../msw/contentTasks';
import { renderWithClient } from '../../renderWithClient';

afterEach(cleanup);

async function setup(tasks: ContentTask[]) {
  const fake = fakeTaskServer(tasks);
  const store = createOfficeStore({ viewport: { width: 1280, height: 800 }, paused: true });
  store.getState().toggleBoard();
  renderWithClient(
    <>
      <Board store={store} />
      <TaskDetail store={store} />
    </>,
  );
  await screen.findByRole('button', { name: tasks[0]!.title });
  return { fake, store, user: userEvent.setup() };
}

const moveButton = (title: string) =>
  within(screen.getByRole('button', { name: title }).closest('li')!).getByRole('button', {
    name: `Mover «${title}»…`,
  });

describe('"Mover…" menu (US4-5, FR-032)', () => {
  it('lists only the valid moves of the card', async () => {
    const { user } = await setup([
      makeTask('review', { id: 'r', title: 'Reel' }),
      makeTask('brief', { id: 'b', title: 'Brief' }),
      makeTask('idea', { id: 'i', title: 'Idea' }),
    ]);
    const items = async (title: string) => {
      await user.click(moveButton(title));
      const menu = screen.getByRole('menu', { name: `Mover «${title}»` });
      const names = within(menu)
        .getAllByRole('menuitem')
        .map((m) => m.textContent);
      await user.keyboard('{Escape}');
      return names;
    };
    expect(await items('Reel')).toEqual(['Aprobada', 'Redactando (pedir cambios)', 'Rechazada']);
    expect(await items('Brief')).toEqual(['Idea', 'Asignar a…']);
    expect(await items('Idea')).toEqual(['Brief']);
  });

  it('runs the same action as the drop (approve)', async () => {
    const { user, fake } = await setup([makeTask('review', { id: 'r', title: 'Reel' })]);
    await user.click(moveButton('Reel'));
    await user.click(screen.getByRole('menuitem', { name: 'Aprobada' }));
    await waitFor(() => expect(fake.tasks()[0]?.status).toBe('approved'));
  });

  it('"Asignar a…" opens the assign dialog', async () => {
    const { user } = await setup([makeTask('brief', { id: 'b', title: 'Brief' })]);
    await user.click(moveButton('Brief'));
    await user.click(screen.getByRole('menuitem', { name: 'Asignar a…' }));
    expect(await screen.findByRole('dialog', { name: 'Asignar a…' })).toBeTruthy();
  });

  it('has no menu where nothing can move (drafting, final states)', async () => {
    await setup([
      makeTask('drafting', { id: 'd', title: 'En curso' }),
      makeTask('rejected', { id: 'x', title: 'Rechazada' }),
    ]);
    for (const title of ['En curso', 'Rechazada']) {
      const item = screen.getByRole('button', { name: title }).closest('li')!;
      expect(within(item).queryByRole('button', { name: /^Mover/ })).toBeNull();
    }
  });

  it('Esc closes the menu without moving the card', async () => {
    const { user, fake } = await setup([makeTask('review', { id: 'r', title: 'Reel' })]);
    await user.click(moveButton('Reel'));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(fake.requests).toEqual([]);
  });
});

describe('"Mover…" hardening (T079-09, T079-15)', () => {
  it('a task at the version limit cannot be sent back to drafting from the menu', async () => {
    const task = makeTask('review', { id: 'r', title: 'Reel' });
    const full = {
      ...task,
      outputs: Array.from({ length: 20 }, (_, i) => ({ ...task.outputs[0]!, version: i + 1 })),
    };
    const { user, store } = await setup([full]);
    await user.click(moveButton('Reel'));
    await user.click(screen.getByRole('menuitem', { name: 'Redactando (pedir cambios)' }));
    expect(store.getState().taskNotice?.message).toMatch(/20 versiones/);
    expect(screen.queryByRole('dialog', { name: 'Pedir cambios' })).toBeNull();
  });

  it('with the menu closed, B and N still reach the office', async () => {
    await setup([makeTask('review', { id: 'r', title: 'Reel' })]);
    const button = moveButton('Reel');
    button.focus();
    let reached = 0;
    const listener = () => (reached += 1);
    window.addEventListener('keydown', listener);
    await userEvent.keyboard('b');
    window.removeEventListener('keydown', listener);
    expect(reached).toBe(1);
  });
});
