import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { TASK_LIMITS, type ContentTask, type Violation } from '@ai-hq/domain';
import { createOfficeStore } from '../../../src/state/store';
import { TaskDetail } from '../../../src/ui/board/TaskDetail';
import { COMPLETE_KIT, storedState } from '../../fixtures/brandKit';
import { makeTask } from '../../fixtures/contentTasks';
import { fakeTaskServer } from '../../msw/contentTasks';
import { server } from '../../msw/server';
import { renderWithClient } from '../../renderWithClient';

afterEach(cleanup);

const violation: Violation = {
  rule: 'hashtags',
  field: 'caption',
  actual: 7,
  limit: 5,
  message: 'Demasiados hashtags: 7 (máximo 5)',
};

function withViolations(task: ContentTask, violations: Violation[]): ContentTask {
  return {
    ...task,
    outputs: task.outputs.map((o, i) => (i === task.outputs.length - 1 ? { ...o, violations } : o)),
  };
}

function setup(task: ContentTask) {
  server.use(http.get('/api/brand-kit', () => HttpResponse.json(storedState(COMPLETE_KIT))));
  const fake = fakeTaskServer([task]);
  const store = createOfficeStore({ viewport: { width: 1280, height: 800 }, paused: true });
  store.getState().openTaskDetail(task.id);
  const { client } = renderWithClient(<TaskDetail store={store} />);
  return { fake, store, client, user: userEvent.setup() };
}

/** A review task with two versions: v1 got feedback, v2 is the latest. */
async function twoVersions() {
  const { fake, store, client, user } = setup(makeTask('review', { id: 't', title: 'Reel' }));
  await user.click(await screen.findByRole('button', { name: 'Pedir cambios' }));
  await user.type(screen.getByRole('textbox', { name: 'Feedback' }), 'Hook más corto');
  await user.click(screen.getByRole('button', { name: 'Enviar' }));
  await waitFor(() => expect(fake.tasks()[0]?.status).toBe('drafting'));
  // The director would request the draft; here the test does it through the API.
  const row = fake.rows.get('t')!;
  const response = await fetch(new URL('/api/tasks/t/produce', window.location.href), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ expectedRevision: row.revision }),
  });
  expect(response.status).toBe(200);
  await client.invalidateQueries();
  return { fake, store, user };
}

describe('review (US3, FR-023, ui-contract "Detalle y revisión")', () => {
  it('shows the latest version in the phone preview with its data and the decisions', async () => {
    setup(makeTask('review', { id: 't', title: 'Reel' }));
    const preview = await screen.findByRole('figure', { name: 'Vista previa en Instagram' });
    expect(await within(preview).findByText('@mi.marca')).toBeTruthy();
    expect(screen.getByText(/^Versión 1 de 1 · Scriptwriter · /)).toBeTruthy();
    expect(screen.getByText('Borrador simulado')).toBeTruthy();
    expect(screen.getByText('Cumple las reglas de Instagram')).toBeTruthy();
    const notes = screen.getByRole('list', { name: 'Notas del borrador' });
    expect(within(notes).getByText('[Borrador simulado de Scriptwriter]')).toBeTruthy();
    for (const name of ['Aprobar', 'Pedir cambios', 'Rechazar']) {
      expect(screen.getByRole('button', { name })).toBeTruthy();
    }
  });

  it('lists the violations of the latest version (US2-4, FR-020)', async () => {
    setup(withViolations(makeTask('review', { id: 't' }), [violation]));
    const list = await screen.findByRole('list', { name: 'Incumplimientos' });
    expect(within(list).getByText('Demasiados hashtags: 7 (máximo 5)')).toBeTruthy();
  });

  it('on X it notes that X weighs URLs and emojis differently', async () => {
    setup(makeTask('review', { id: 't', platform: 'x', format: 'post' }));
    expect(await screen.findByText('X cuenta URLs y emojis con otro peso')).toBeTruthy();
  });

  it('"Aprobar" without violations approves the latest version (US3-2, FR-021a)', async () => {
    const { user, fake } = setup(makeTask('review', { id: 't' }));
    await user.click(await screen.findByRole('button', { name: 'Aprobar' }));
    await waitFor(() =>
      expect(fake.tasks()[0]).toMatchObject({ status: 'approved', approvedVersion: 1 }),
    );
  });

  it('"Aprobar" with violations asks to confirm them first (US3-3, FR-021)', async () => {
    const { user, fake } = setup(withViolations(makeTask('review', { id: 't' }), [violation]));
    await user.click(await screen.findByRole('button', { name: 'Aprobar' }));
    let confirm = screen.getByRole('alertdialog', { name: '¿Aprobar con 1 incumplimiento?' });
    expect(within(confirm).getByText('Demasiados hashtags: 7 (máximo 5)')).toBeTruthy();
    await user.click(within(confirm).getByRole('button', { name: 'Cancelar' }));
    expect(fake.tasks()[0]?.status).toBe('review');
    await user.click(screen.getByRole('button', { name: 'Aprobar' }));
    confirm = screen.getByRole('alertdialog');
    await user.click(within(confirm).getByRole('button', { name: 'Aprobar igualmente' }));
    await waitFor(() => expect(fake.tasks()[0]?.status).toBe('approved'));
    expect(fake.requests.at(-1)?.body).toEqual({ confirmViolations: true, expectedRevision: 1 });
  });

  it('"Pedir cambios" requires feedback and sends it (US3-4, US3-5, FR-024)', async () => {
    const { user, fake } = setup(makeTask('review', { id: 't' }));
    await user.click(await screen.findByRole('button', { name: 'Pedir cambios' }));
    const dialog = screen.getByRole('dialog', { name: 'Pedir cambios' });
    await user.click(within(dialog).getByRole('button', { name: 'Enviar' }));
    expect(within(dialog).getByText('El feedback es obligatorio')).toBeTruthy();
    expect(fake.requests).toEqual([]);
    expect(within(dialog).getByText(`0/${TASK_LIMITS.feedback}`)).toBeTruthy();
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Feedback' }),
      'Hook más corto, sin emojis',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Enviar' }));
    await waitFor(() => expect(fake.tasks()[0]?.status).toBe('drafting'));
    expect(fake.tasks()[0]?.feedback[0]).toMatchObject({
      kind: 'changes_requested',
      text: 'Hook más corto, sin emojis',
      version: 1,
    });
  });

  it('"Rechazar" asks for confirmation with an optional reason (US3-6, FR-025)', async () => {
    const { user, fake } = setup(makeTask('review', { id: 't' }));
    await user.click(await screen.findByRole('button', { name: 'Rechazar' }));
    const confirm = screen.getByRole('alertdialog', { name: '¿Rechazar la tarea?' });
    await user.type(
      within(confirm).getByRole('textbox', { name: 'Motivo (opcional)' }),
      'Fuera de tono',
    );
    await user.click(within(confirm).getByRole('button', { name: 'Rechazar' }));
    await waitFor(() => expect(fake.tasks()[0]?.status).toBe('rejected'));
    expect(fake.tasks()[0]?.feedback[0]).toMatchObject({ kind: 'rejected', text: 'Fuera de tono' });
  });

  it('shows the history of versions with their feedback and lets older ones be viewed (US3-7)', async () => {
    const { user } = await twoVersions();
    await screen.findByText(/^Versión 2 de 2 · /);
    const notes = screen.getByRole('list', { name: 'Notas del borrador' });
    expect(within(notes).getByText('Cambios aplicados: Hook más corto')).toBeTruthy();
    const history = screen.getByRole('list', { name: 'Historial' });
    expect(
      within(history).getByText(/Cambios pedidos en la versión 1: Hook más corto/),
    ).toBeTruthy();

    await user.selectOptions(screen.getByRole('combobox', { name: 'Versión' }), '1');
    expect(screen.getByText(/^Versión 1 de 2 · /)).toBeTruthy();
    // Deciding needs the latest version on screen (FR-021a).
    expect(screen.getByRole('button', { name: 'Aprobar' })).toHaveProperty('disabled', true);
    expect(screen.getByText('Vuelve a la última versión para decidir')).toBeTruthy();
  });

  it('disables "Pedir cambios" at the version limit with the reason (FR-026)', async () => {
    const task = makeTask('review', { id: 't' });
    const twenty = {
      ...task,
      outputs: Array.from({ length: 20 }, (_, i) => ({ ...task.outputs[0]!, version: i + 1 })),
    };
    setup(twenty);
    const button = await screen.findByRole('button', { name: 'Pedir cambios' });
    expect(button).toHaveProperty('disabled', true);
    expect(screen.getByText(/20 versiones/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Aprobar' })).toHaveProperty('disabled', false);
  });

  it('another tab changed the task: says so and shows the current task', async () => {
    const { user, fake } = setup(makeTask('review', { id: 't' }));
    await screen.findByRole('button', { name: 'Aprobar' });
    fake.touch('t', (task) => ({ ...task, title: 'Retitulada' }));
    await user.click(screen.getByRole('button', { name: 'Aprobar' }));
    expect(await screen.findByText('La tarea cambió en otra pestaña')).toBeTruthy();
    expect(screen.getByRole('dialog', { name: 'Retitulada' })).toBeTruthy();
  });

  it('Esc closes only the innermost dialog (US3-8)', async () => {
    const { user, store } = setup(makeTask('review', { id: 't', title: 'Reel' }));
    await user.click(await screen.findByRole('button', { name: 'Pedir cambios' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Pedir cambios' })).toBeNull();
    expect(store.getState().taskDialog).toEqual({ kind: 'detail', taskId: 't' });
    await user.keyboard('{Escape}');
    expect(store.getState().taskDialog).toBeNull();
  });
});

describe('review hardening (T079-05, T079-13, T079-14)', () => {
  it('each violation names its field, the value found and the limit', async () => {
    setup(withViolations(makeTask('review', { id: 't' }), [violation]));
    const list = await screen.findByRole('list', { name: 'Incumplimientos' });
    expect(within(list).getByText('caption: 7 (límite 5)')).toBeTruthy();
  });

  it('the approval is pinned to the revision on screen when the confirmation opened', async () => {
    const { user, fake } = setup(withViolations(makeTask('review', { id: 't' }), [violation]));
    await user.click(await screen.findByRole('button', { name: 'Aprobar' }));
    fake.touch('t'); // another tab produced a newer revision meanwhile
    await user.click(screen.getByRole('button', { name: 'Aprobar igualmente' }));
    expect(fake.requests.at(-1)?.body).toEqual({ confirmViolations: true, expectedRevision: 1 });
    expect(await screen.findByText('La tarea cambió en otra pestaña')).toBeTruthy();
    expect(fake.tasks()[0]?.status).toBe('review');
  });

  it('a failed approval shows its reason inside the confirmation', async () => {
    const { user, fake } = setup(withViolations(makeTask('review', { id: 't' }), [violation]));
    await user.click(await screen.findByRole('button', { name: 'Aprobar' }));
    fake.failNextWrite();
    await user.click(screen.getByRole('button', { name: 'Aprobar igualmente' }));
    const confirm = screen.getByRole('alertdialog');
    expect((await within(confirm).findByRole('alert')).textContent).toBe('No se pudo guardar');
  });
});
