import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import type { ContentTask } from '@ai-hq/domain';
import { createOfficeStore } from '../../../src/state/store';
import { TaskDetail } from '../../../src/ui/board/TaskDetail';
import { COMPLETE_KIT, storedState } from '../../fixtures/brandKit';
import { blockedTask, makeTask } from '../../fixtures/contentTasks';
import { fakeTaskServer } from '../../msw/contentTasks';
import { server } from '../../msw/server';
import { renderWithClient } from '../../renderWithClient';

afterEach(cleanup);

const newStore = () => createOfficeStore({ viewport: { width: 1280, height: 800 }, paused: true });

function setup(tasks: ContentTask[], id: string) {
  server.use(http.get('/api/brand-kit', () => HttpResponse.json(storedState(COMPLETE_KIT))));
  const fake = fakeTaskServer(tasks, { pillars: COMPLETE_KIT.pillars });
  const store = newStore();
  store.getState().openTaskDetail(id);
  renderWithClient(<TaskDetail store={store} />);
  return { fake, store, user: userEvent.setup() };
}

describe('TaskDetail (US1-8, FR-005, FR-006, ui-contract "Detalle y revisión")', () => {
  it('is a dialog named by the task title with its data', async () => {
    setup([makeTask('brief', { id: 't', title: 'Reel de lanzamiento', pillar: 'Nutrición' })], 't');
    const dialog = await screen.findByRole('dialog', { name: 'Reel de lanzamiento' });
    const data = within(dialog).getByRole('list', { name: 'Datos de la tarea' });
    for (const text of ['Brief', 'Instagram', 'Reel', 'Nutrición', 'Media']) {
      expect(within(data).getByText(text)).toBeTruthy();
    }
  });

  it('marks a pillar that is no longer in the brand kit (spec edge case)', async () => {
    setup([makeTask('brief', { id: 't', pillar: 'Producto' })], 't');
    expect(await screen.findByText('Producto (ya no está en el brand kit)')).toBeTruthy();
  });

  it('edits an "Idea" task and completing brief + pillar moves it to "Brief" (US1-8, FR-003)', async () => {
    const { user, fake } = setup([makeTask('idea', { id: 't', title: 'Ideas de verano' })], 't');
    await user.click(await screen.findByRole('button', { name: 'Editar' }));
    const form = await screen.findByRole('dialog', { name: 'Editar tarea' });
    const title = within(form).getByRole<HTMLInputElement>('textbox', { name: 'Título' });
    expect(title.value).toBe('Ideas de verano');
    await user.type(within(form).getByRole('textbox', { name: 'Brief' }), 'Recetas para el calor');
    await waitFor(() =>
      expect(
        within(form)
          .getAllByRole('option')
          .map((o) => o.textContent),
      ).toContain('Nutrición'),
    );
    await user.selectOptions(within(form).getByRole('combobox', { name: 'Pilar' }), 'Nutrición');
    await user.click(within(form).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Editar tarea' })).toBeNull());
    expect(fake.tasks()[0]).toMatchObject({ status: 'brief', pillar: 'Nutrición' });
    const data = screen.getByRole('list', { name: 'Datos de la tarea' });
    expect(within(data).getByText('Brief')).toBeTruthy();
  });

  it('after "Brief" only priority, due date and tags can be edited (FR-005)', async () => {
    const { user, fake } = setup([makeTask('approved', { id: 't' })], 't');
    await user.click(await screen.findByRole('button', { name: 'Editar' }));
    const form = await screen.findByRole('dialog', { name: 'Editar tarea' });
    for (const name of ['Título', 'Brief']) {
      expect(within(form).getByRole('textbox', { name })).toHaveProperty('readOnly', true);
    }
    for (const name of ['Red', 'Formato', 'Pilar']) {
      expect(within(form).getByRole('combobox', { name })).toHaveProperty('disabled', true);
    }
    await user.click(within(form).getByRole('radio', { name: 'Alta' }));
    await user.click(within(form).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(fake.tasks()[0]?.priority).toBe('high'));
    expect(fake.requests.at(-1)?.body).toEqual({
      priority: 'high',
      dueDate: null,
      tags: [],
      expectedRevision: 1,
    });
  });

  it.each(['rejected', 'published'] as const)('a %s task cannot be edited', async (status) => {
    setup([makeTask(status, { id: 't' })], 't');
    await screen.findByRole('dialog');
    expect(screen.queryByRole('button', { name: 'Editar' })).toBeNull();
  });

  it('"Borrar tarea" asks for confirmation and deletes (FR-006)', async () => {
    const { user, fake, store } = setup([makeTask('review', { id: 't', title: 'Reel' })], 't');
    await user.click(await screen.findByRole('button', { name: 'Borrar tarea' }));
    const confirm = screen.getByRole('alertdialog', { name: '¿Borrar «Reel»?' });
    await user.click(within(confirm).getByRole('button', { name: 'Cancelar' }));
    expect(fake.rows.has('t')).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Borrar tarea' }));
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Confirmar' }),
    );
    await waitFor(() => expect(fake.rows.has('t')).toBe(false));
    expect(store.getState().taskDialog).toBeNull();
  });

  it('"Borrar tarea" is disabled while the task is being drafted, with the reason', async () => {
    setup([makeTask('drafting', { id: 't' })], 't');
    const button = await screen.findByRole('button', { name: 'Borrar tarea' });
    expect(button).toHaveProperty('disabled', true);
    expect(screen.getByText('No se puede borrar mientras se redacta')).toBeTruthy();
  });

  it('lists the history: creation and each transition in order', async () => {
    setup([makeTask('approved', { id: 't' })], 't');
    const history = await screen.findByRole('list', { name: 'Historial' });
    const items = within(history)
      .getAllByRole('listitem')
      .map((li) => li.textContent ?? '');
    expect(items.map((text) => text.replace(/ · .*$/, ''))).toEqual([
      'Creada en Brief',
      'Brief → Redactando',
      'Redactando → En revisión',
      'En revisión → Aprobada',
    ]);
  });

  it('says when the task no longer exists (deleted in another tab)', async () => {
    const { user, store } = setup([], 'gone');
    expect(await screen.findByText('La tarea ya no existe')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(store.getState().taskDialog).toBeNull();
  });

  it('Esc closes the detail without changing the task', async () => {
    const { user, store, fake } = setup([makeTask('brief', { id: 't' })], 't');
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    expect(store.getState().taskDialog).toBeNull();
    expect(fake.requests).toEqual([]);
  });
});

describe('TaskDetail — blocked generation (FR-018)', () => {
  it('shows the reason and what is missing in an alert', async () => {
    setup([blockedTask({ id: 't' })], 't');
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Bloqueada: red no disponible');
    expect(within(alert).getByText('Instagram')).toBeTruthy();
  });

  it('"Reintentar" repeats the check and unblocks the task when it passes', async () => {
    const { user, fake } = setup([blockedTask({ id: 't' })], 't');
    await user.click(await screen.findByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(fake.tasks()[0]?.blocked).toBeNull());
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('"Reintentar" with the check still failing keeps it blocked with the new reason', async () => {
    const { user, fake } = setup([blockedTask({ id: 't' })], 't');
    fake.setGate({ allowed: false, reason: 'brand_incomplete', missing: ['Nicho'] });
    await user.click(await screen.findByRole('button', { name: 'Reintentar' }));
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain('Bloqueada: brand kit incompleto'),
    );
    expect(within(screen.getByRole('alert')).getByText('Nicho')).toBeTruthy();
  });

  it('"Completar brand kit" opens the 003 form on the first gap', async () => {
    const { user, store } = setup([blockedTask({ id: 't' })], 't');
    await user.click(await screen.findByRole('button', { name: 'Completar brand kit' }));
    expect(store.getState().brandKitOpen).toBe(true);
    expect(store.getState().brandKitFocus).toBe('missing');
  });

  it('an imported drafting task says how to resume it (FR-041)', async () => {
    const task = blockedTask({ id: 't' });
    setup([{ ...task, blocked: { reason: 'imported', missing: [], at: task.updatedAt } }], 't');
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Importada mientras se redactaba: pulsa Reintentar',
    );
  });
});

describe('editing after another tab changed the task (T079-08)', () => {
  it('a stale save shows the current values instead of resending the old ones', async () => {
    const { user, fake } = setup([makeTask('idea', { id: 't', title: 'Original' })], 't');
    await user.click(await screen.findByRole('button', { name: 'Editar' }));
    const form = await screen.findByRole('dialog', { name: 'Editar tarea' });
    await user.type(within(form).getByRole('textbox', { name: 'Brief' }), 'Mi brief');
    fake.touch('t', (task) => ({ ...task, title: 'Cambiada en otra pestaña' }));
    await user.click(within(form).getByRole('button', { name: 'Guardar' }));
    expect(await within(form).findByText('La tarea cambió en otra pestaña')).toBeTruthy();
    expect(within(form).getByRole<HTMLInputElement>('textbox', { name: 'Título' }).value).toBe(
      'Cambiada en otra pestaña',
    );
    expect(fake.tasks()[0]?.title).toBe('Cambiada en otra pestaña');
  });
});
