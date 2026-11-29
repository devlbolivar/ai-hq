import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { EMPTY_BRAND_KIT } from '@ai-hq/domain';
import { createOfficeStore } from '../../../src/state/store';
import { TaskForm } from '../../../src/ui/board/TaskForm';
import { COMPLETE_KIT, storedState } from '../../fixtures/brandKit';
import { fakeTaskServer } from '../../msw/contentTasks';
import { server } from '../../msw/server';
import { renderWithClient } from '../../renderWithClient';

afterEach(cleanup);

const newStore = () => createOfficeStore({ viewport: { width: 1280, height: 800 }, paused: true });

function withKit(kit = COMPLETE_KIT) {
  server.use(http.get('/api/brand-kit', () => HttpResponse.json(storedState(kit))));
}

async function open(store = newStore()) {
  store.getState().openNewTask();
  const view = renderWithClient(<TaskForm store={store} />);
  const dialog = await screen.findByRole('dialog', { name: 'Nueva tarea' });
  return { store, dialog, user: userEvent.setup(), ...view };
}

const field = (name: string) => screen.getByRole('textbox', { name });
const select = (name: string) => screen.getByRole<HTMLSelectElement>('combobox', { name });
const optionsOf = (name: string) =>
  within(select(name))
    .getAllByRole<HTMLOptionElement>('option')
    .map((o) => o.textContent);

describe('TaskForm — new task (US1, ui-contract "Formulario de tarea")', () => {
  it('is the "Nueva tarea" dialog with every field and its counters', async () => {
    withKit();
    fakeTaskServer([], { pillars: COMPLETE_KIT.pillars });
    await open();
    expect(field('Título')).toBeTruthy();
    expect(screen.getByText('0/120')).toBeTruthy();
    expect(select('Red').value).toBe('instagram');
    expect(field('Brief')).toBeTruthy();
    expect(screen.getByText('0/2000')).toBeTruthy();
    expect(screen.getByRole('radiogroup', { name: 'Prioridad' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Media' })).toHaveProperty('checked', true);
    expect(screen.getByLabelText('Fecha límite')).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Etiquetas' })).toBeTruthy();
  });

  it('offers only the formats of the network and clears an unavailable one (US1-4)', async () => {
    withKit();
    fakeTaskServer([], { pillars: COMPLETE_KIT.pillars });
    const { user } = await open();
    expect(optionsOf('Formato')).toEqual(['Elige un formato', 'Reel', 'Carrusel', 'Story', 'Post']);
    await user.selectOptions(select('Formato'), 'Story');
    await user.selectOptions(select('Red'), 'x');
    expect(optionsOf('Formato')).toEqual(['Elige un formato', 'Post', 'Hilo', 'Video']);
    expect(select('Formato').value).toBe('');
    expect(screen.getByText('Elige un formato de X')).toBeTruthy();
    await user.selectOptions(select('Formato'), 'Hilo');
    await user.selectOptions(select('Red'), 'linkedin');
    expect(select('Formato').value).toBe('');
  });

  it('lists the pillars of the saved brand kit (US1-5)', async () => {
    withKit();
    fakeTaskServer([], { pillars: COMPLETE_KIT.pillars });
    await open();
    await waitFor(() => expect(optionsOf('Pilar')).toEqual(['Sin pilar', ...COMPLETE_KIT.pillars]));
    expect(screen.queryByText('Añade pilares en el brand kit')).toBeNull();
  });

  it('shows "Añade pilares en el brand kit" when the kit has none or there is no kit', async () => {
    withKit({ ...EMPTY_BRAND_KIT, niche: 'Algo' });
    fakeTaskServer([], { pillars: [] });
    await open();
    expect(await screen.findByText('Añade pilares en el brand kit')).toBeTruthy();
    expect(optionsOf('Pilar')).toEqual(['Sin pilar']);
  });

  it('saves a title-only task in "Idea" with priority media (US1-2)', async () => {
    withKit();
    const fake = fakeTaskServer([], { pillars: COMPLETE_KIT.pillars });
    const { user, store } = await open();
    await user.type(field('Título'), '  Ideas de verano ');
    await user.selectOptions(select('Formato'), 'Reel');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(store.getState().taskDialog).toBeNull());
    expect(fake.requests.at(-1)?.body).toEqual({
      title: '  Ideas de verano ',
      brief: '',
      platform: 'instagram',
      format: 'reel',
      pillar: '',
      priority: 'med',
      dueDate: null,
      tags: [],
    });
    expect(fake.tasks()[0]).toMatchObject({ title: 'Ideas de verano', status: 'idea' });
  });

  it('saves with brief and pillar directly in "Brief" (US1-3), with tags and due date', async () => {
    withKit();
    const fake = fakeTaskServer([], { pillars: COMPLETE_KIT.pillars });
    const { user } = await open();
    await user.type(field('Título'), 'Reel de lanzamiento');
    await user.selectOptions(select('Formato'), 'Reel');
    await user.type(field('Brief'), 'Presentar el batch del domingo');
    await waitFor(() => expect(optionsOf('Pilar')).toContain('Batch cooking'));
    await user.selectOptions(select('Pilar'), 'Batch cooking');
    await user.click(screen.getByRole('radio', { name: 'Alta' }));
    await user.type(screen.getByLabelText('Fecha límite'), '2026-12-05');
    await user.click(screen.getByRole('button', { name: 'Añadir etiqueta' }));
    await user.type(screen.getByRole('textbox', { name: 'Etiqueta 1' }), 'lanzamiento');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(fake.tasks()).toHaveLength(1));
    expect(fake.tasks()[0]).toMatchObject({
      status: 'brief',
      pillar: 'Batch cooking',
      priority: 'high',
      dueDate: '2026-12-05',
      tags: ['lanzamiento'],
    });
  });

  it('shows every issue next to its field and focuses the first, saving nothing (US1-9)', async () => {
    withKit();
    const fake = fakeTaskServer([], { pillars: COMPLETE_KIT.pillars });
    const { user, store } = await open();
    await user.type(field('Brief'), 'x'.repeat(5));
    await user.click(screen.getByRole('button', { name: 'Añadir etiqueta' }));
    await user.type(screen.getByRole('textbox', { name: 'Etiqueta 1' }), 'a'.repeat(31));
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(field('Título').getAttribute('aria-invalid')).toBe('true');
    expect(select('Formato').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('textbox', { name: 'Etiqueta 1' }).getAttribute('aria-invalid')).toBe(
      'true',
    );
    expect(document.activeElement).toBe(field('Título'));
    expect(fake.requests).toEqual([]);
    expect(store.getState().taskDialog).toEqual({ kind: 'new' });
  });

  it('shows the 400 issues of the server next to the fields', async () => {
    withKit();
    fakeTaskServer([], { pillars: COMPLETE_KIT.pillars });
    server.use(
      http.post('/api/tasks', () =>
        HttpResponse.json(
          {
            error: 'invalid_task',
            issues: [
              { path: ['title'], code: 'too_long', message: 'Título: máximo 120 caracteres.' },
            ],
          },
          { status: 400 },
        ),
      ),
    );
    const { user } = await open();
    await user.type(field('Título'), 'Algo');
    await user.selectOptions(select('Formato'), 'Reel');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Título: máximo 120 caracteres.')).toBeTruthy();
    expect(document.activeElement).toBe(field('Título'));
  });

  it('shows the reason when the task limit is reached', async () => {
    withKit();
    fakeTaskServer([], { pillars: COMPLETE_KIT.pillars });
    server.use(
      http.post('/api/tasks', () =>
        HttpResponse.json(
          { error: 'task_limit', message: 'Has alcanzado el máximo de 200 tareas' },
          { status: 409 },
        ),
      ),
    );
    const { user } = await open();
    await user.type(field('Título'), 'Una más');
    await user.selectOptions(select('Formato'), 'Reel');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Has alcanzado el máximo de 200 tareas',
    );
  });

  it('disables "Guardar" while saving', async () => {
    withKit();
    fakeTaskServer([], { pillars: COMPLETE_KIT.pillars });
    let release!: () => void;
    server.use(
      http.post('/api/tasks', async () => {
        await new Promise<void>((resolve) => (release = resolve));
        return HttpResponse.json({ error: 'write_failed' }, { status: 500 });
      }),
    );
    const { user } = await open();
    await user.type(field('Título'), 'Lenta');
    await user.selectOptions(select('Formato'), 'Reel');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Guardar' })).toHaveProperty('disabled', true),
    );
    release();
    expect((await screen.findByRole('alert')).textContent).toContain('No se pudo guardar');
  });

  it('Esc and "Cancelar" close without saving', async () => {
    withKit();
    const fake = fakeTaskServer([], { pillars: COMPLETE_KIT.pillars });
    const { user, store } = await open();
    await user.keyboard('{Escape}');
    expect(store.getState().taskDialog).toBeNull();
    store.getState().openNewTask();
    await screen.findByRole('dialog', { name: 'Nueva tarea' });
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(store.getState().taskDialog).toBeNull();
    expect(fake.requests).toEqual([]);
  });
});
