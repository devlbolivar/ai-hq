import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ContentTask } from '@ai-hq/domain';
import { createOfficeStore } from '../../../src/state/store';
import { Board } from '../../../src/ui/board/Board';
import { TaskDetail } from '../../../src/ui/board/TaskDetail';
import { COMPLETE_KIT, storedState } from '../../fixtures/brandKit';
import { makeTask } from '../../fixtures/contentTasks';
import { fakeTaskServer } from '../../msw/contentTasks';
import { server } from '../../msw/server';
import { renderWithClient } from '../../renderWithClient';

afterEach(cleanup);

async function setup(tasks: ContentTask[]) {
  server.use(http.get('/api/brand-kit', () => HttpResponse.json(storedState(COMPLETE_KIT))));
  const fake = fakeTaskServer(tasks, { pillars: COMPLETE_KIT.pillars });
  const store = createOfficeStore({ viewport: { width: 1280, height: 800 }, paused: true });
  store.getState().toggleBoard();
  renderWithClient(
    <>
      <Board store={store} />
      <TaskDetail store={store} />
    </>,
  );
  await screen.findByRole('button', { name: tasks[0]!.title });
  return { fake, store };
}

const dataTransfer = () => ({ setData: () => {}, effectAllowed: '', dropEffect: '' });
const card = (title: string) => screen.getByRole('button', { name: title }).closest('li')!;
const columnOf = (name: string) =>
  screen.getByRole('list', { name: new RegExp(`^${name} \\(\\d+\\)$`) }).parentElement!;

function drag(title: string, to: string) {
  fireEvent.dragStart(card(title), { dataTransfer: dataTransfer() });
  fireEvent.dragOver(columnOf(to), { dataTransfer: dataTransfer() });
  fireEvent.drop(columnOf(to), { dataTransfer: dataTransfer() });
  fireEvent.dragEnd(card(title));
}

describe('dropping a card on a column (US4, FR-031)', () => {
  it('highlights only the columns the dragged card can move to', async () => {
    await setup([makeTask('review', { id: 'r', title: 'Reel' })]);
    fireEvent.dragStart(card('Reel'), { dataTransfer: dataTransfer() });
    for (const name of ['Aprobada', 'Redactando', 'Rechazada']) {
      expect(columnOf(name).getAttribute('data-drop')).toBe('valid');
    }
    for (const name of ['Idea', 'Brief', 'Programada', 'Publicada', 'En revisión']) {
      expect(columnOf(name).getAttribute('data-drop')).toBeNull();
    }
    fireEvent.dragEnd(card('Reel'));
    expect(columnOf('Aprobada').getAttribute('data-drop')).toBeNull();
  });

  it('review → "Aprobada" approves like the button (US4-1)', async () => {
    const { fake } = await setup([makeTask('review', { id: 'r', title: 'Reel' })]);
    drag('Reel', 'Aprobada');
    await waitFor(() => expect(fake.tasks()[0]?.status).toBe('approved'));
  });

  it('review with violations → "Aprobada" asks for the same confirmation', async () => {
    const task = makeTask('review', { id: 'r', title: 'Reel' });
    const violation = {
      rule: 'hashtags',
      field: 'caption',
      actual: 7,
      limit: 5,
      message: 'Demasiados',
    } as const;
    const flagged = { ...task, outputs: [{ ...task.outputs[0]!, violations: [violation] }] };
    const { fake } = await setup([flagged]);
    drag('Reel', 'Aprobada');
    expect(
      await screen.findByRole('alertdialog', { name: '¿Aprobar con 1 incumplimiento?' }),
    ).toBeTruthy();
    expect(fake.tasks()[0]?.status).toBe('review');
  });

  it('review → "Redactando" opens "Pedir cambios"; cancelling leaves the card (US4-2)', async () => {
    const { fake } = await setup([makeTask('review', { id: 'r', title: 'Reel' })]);
    drag('Reel', 'Redactando');
    const dialog = await screen.findByRole('dialog', { name: 'Pedir cambios' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(fake.tasks()[0]?.status).toBe('review');
  });

  it('review → "Rechazada" opens the reject confirmation', async () => {
    await setup([makeTask('review', { id: 'r', title: 'Reel' })]);
    drag('Reel', 'Rechazada');
    expect(await screen.findByRole('alertdialog', { name: '¿Rechazar la tarea?' })).toBeTruthy();
  });

  it('brief → "Redactando" asks which agent (US4-4)', async () => {
    await setup([makeTask('brief', { id: 'b', title: 'Brief' })]);
    drag('Brief', 'Redactando');
    expect(await screen.findByRole('dialog', { name: 'Asignar a…' })).toBeTruthy();
  });

  it('idea → "Brief" opens "Editar tarea" to complete brief and pillar', async () => {
    await setup([makeTask('idea', { id: 'i', title: 'Idea suelta' })]);
    drag('Idea suelta', 'Brief');
    expect(await screen.findByRole('dialog', { name: 'Editar tarea' })).toBeTruthy();
  });

  it('an invalid move is rejected with the reason and the card stays (US4-3)', async () => {
    const { fake, store } = await setup([makeTask('idea', { id: 'i', title: 'Idea suelta' })]);
    drag('Idea suelta', 'Aprobada');
    await waitFor(() =>
      expect(store.getState().taskNotice?.message).toBe(
        'Una tarea solo se aprueba desde En revisión',
      ),
    );
    expect(fake.requests).toEqual([]);
    expect(within(columnOf('Idea')).getByRole('button', { name: 'Idea suelta' })).toBeTruthy();
  });

  it('in the network view the columns are not drop targets (FR-031)', async () => {
    const { fake, store } = await setup([makeTask('review', { id: 'r', title: 'Reel' })]);
    act(() => store.getState().setBoardView('network'));
    fireEvent.dragStart(card('Reel'), { dataTransfer: dataTransfer() });
    const instagram = columnOf('Instagram');
    expect(instagram.getAttribute('data-drop')).toBeNull();
    fireEvent.drop(instagram, { dataTransfer: dataTransfer() });
    expect(store.getState().taskNotice).toBeNull();
    expect(fake.requests).toEqual([]);
  });
});
