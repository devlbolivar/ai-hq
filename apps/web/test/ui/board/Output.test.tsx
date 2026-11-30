import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  exportFileName,
  formatForClipboard,
  formatMarkdown,
  formatPlainText,
  type ContentTask,
} from '@ai-hq/domain';
import { createOfficeStore, type TaskAction } from '../../../src/state/store';
import { Board } from '../../../src/ui/board/Board';
import { TaskDetail } from '../../../src/ui/board/TaskDetail';
import { localToday } from '../../../src/ui/board/useClock';
import { makeTask } from '../../fixtures/contentTasks';
import { fakeTaskServer } from '../../msw/contentTasks';
import { renderWithClient } from '../../renderWithClient';

let downloads: { name: string; text: Promise<string> }[] = [];
let writeText: ReturnType<typeof vi.fn>;

beforeEach(() => {
  downloads = [];
  let lastBlob: Blob | null = null;
  URL.createObjectURL = vi.fn((blob: Blob) => {
    lastBlob = blob;
    return 'blob:x';
  });
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    downloads.push({ name: this.download, text: lastBlob!.text() });
  });
  writeText = vi.fn(() => Promise.resolve());
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const TODAY = localToday();
const tomorrow = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return localToday(d);
};

function setup(task: ContentTask, action?: TaskAction) {
  const fake = fakeTaskServer([task], { today: TODAY });
  const store = createOfficeStore({ viewport: { width: 1280, height: 800 }, paused: true });
  store.getState().openTaskDetail(task.id, action);
  renderWithClient(<TaskDetail store={store} />);
  const user = userEvent.setup();
  // user-event installs its own clipboard stub: ours goes on top of it.
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  return { fake, store, user };
}

describe('copy and export (US5-1–US5-3, FR-033–FR-035)', () => {
  it('"Copiar" writes the approved version as ready-to-paste text and says "Copiado"', async () => {
    const task = makeTask('approved', { id: 't' });
    const { user } = setup(task);
    await user.click(await screen.findByRole('button', { name: 'Copiar' }));
    const expected = formatForClipboard(task);
    expect(expected.ok && writeText).toHaveBeenCalledWith(expected.ok ? expected.text : '');
    expect(await screen.findByRole('status')).toHaveProperty('textContent', 'Copiado');
  });

  it('when the clipboard fails, shows the text selected to copy by hand', async () => {
    writeText.mockRejectedValueOnce(new Error('denied'));
    const task = makeTask('published', { id: 't' });
    const { user } = setup(task);
    await user.click(await screen.findByRole('button', { name: 'Copiar' }));
    expect(
      await screen.findByText('No se pudo copiar automáticamente: cópialo a mano'),
    ).toBeTruthy();
    const box = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Contenido para copiar' });
    expect(box.readOnly).toBe(true);
    const formatted = formatForClipboard(task);
    expect(box.value).toBe(formatted.ok ? formatted.text : '');
  });

  it.each([
    ['Exportar .md', 'md', formatMarkdown],
    ['Exportar .txt', 'txt', formatPlainText],
  ] as const)(
    '"%s" downloads the approved version with its file name',
    async (label, ext, format) => {
      const task = makeTask('scheduled', { id: 't' });
      const { user } = setup(task);
      await user.click(await screen.findByRole('button', { name: label }));
      expect(downloads).toHaveLength(1);
      expect(downloads[0]!.name).toBe(exportFileName(task, TODAY, ext));
      const formatted = format(task);
      expect(await downloads[0]!.text).toBe(formatted.ok ? formatted.text : '');
    },
  );

  it.each(['idea', 'brief', 'drafting', 'review', 'rejected'] as const)(
    'a task in %s has no copy or export (SC-005)',
    async (status) => {
      setup(makeTask(status, { id: 't' }));
      await screen.findByRole('dialog');
      for (const name of ['Copiar', 'Exportar .md', 'Exportar .txt']) {
        expect(screen.queryByRole('button', { name })).toBeNull();
      }
    },
  );
});

describe('schedule and publish (US5-4–US5-8, FR-036, FR-037)', () => {
  it('"Programar" asks for a date from today and an optional time (US5-4)', async () => {
    const { user, fake } = setup(makeTask('approved', { id: 't' }));
    await user.click(await screen.findByRole('button', { name: 'Programar' }));
    const dialog = screen.getByRole('dialog', { name: 'Programar' });
    const date = within(dialog).getByLabelText<HTMLInputElement>('Fecha');
    expect(date.min).toBe(TODAY);
    fireEvent.change(date, { target: { value: tomorrow() } });
    fireEvent.change(within(dialog).getByLabelText('Hora (opcional)'), {
      target: { value: '09:30' },
    });
    await user.click(within(dialog).getByRole('button', { name: 'Programar' }));
    await waitFor(() => expect(fake.tasks()[0]?.status).toBe('scheduled'));
    expect(fake.tasks()[0]?.schedule).toEqual({ date: tomorrow(), time: '09:30' });
  });

  it('a date before today is refused with the reason', async () => {
    const { user, fake } = setup(makeTask('approved', { id: 't' }));
    await user.click(await screen.findByRole('button', { name: 'Programar' }));
    const dialog = screen.getByRole('dialog', { name: 'Programar' });
    fireEvent.change(within(dialog).getByLabelText('Fecha'), { target: { value: '2020-01-01' } });
    await user.click(within(dialog).getByRole('button', { name: 'Programar' }));
    expect(await within(dialog).findByRole('alert')).toBeTruthy();
    expect(fake.tasks()[0]?.status).toBe('approved');
  });

  it('a scheduled task can change its date or be unscheduled (US5-5)', async () => {
    const { user, fake } = setup(makeTask('scheduled', { id: 't' }));
    await user.click(await screen.findByRole('button', { name: 'Cambiar fecha' }));
    const dialog = screen.getByRole('dialog', { name: 'Cambiar fecha' });
    fireEvent.change(within(dialog).getByLabelText('Fecha'), { target: { value: tomorrow() } });
    await user.click(within(dialog).getByRole('button', { name: 'Programar' }));
    await waitFor(() => expect(fake.tasks()[0]?.schedule?.date).toBe(tomorrow()));

    await user.click(screen.getByRole('button', { name: 'Desprogramar' }));
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Confirmar' }),
    );
    await waitFor(() => expect(fake.tasks()[0]?.status).toBe('approved'));
    expect(fake.tasks()[0]?.schedule).toBeNull();
  });

  it('"Marcar publicada" with a link (US5-6), and refuses a link that is not http(s) (US5-7)', async () => {
    const { user, fake } = setup(makeTask('scheduled', { id: 't' }));
    await user.click(await screen.findByRole('button', { name: 'Marcar publicada' }));
    const dialog = screen.getByRole('dialog', { name: 'Marcar publicada' });
    const link = within(dialog).getByRole('textbox', { name: 'Link de la publicación (opcional)' });
    await user.type(link, 'ftp://example.com/p');
    await user.click(within(dialog).getByRole('button', { name: 'Marcar publicada' }));
    expect(within(dialog).getByText('El link debe empezar por http:// o https://')).toBeTruthy();
    expect(fake.requests.filter((r) => r.path.endsWith('/publish'))).toEqual([]);
    await user.clear(link);
    await user.type(link, 'https://example.com/p/1');
    await user.click(within(dialog).getByRole('button', { name: 'Marcar publicada' }));
    await waitFor(() => expect(fake.tasks()[0]?.status).toBe('published'));
    expect(fake.tasks()[0]?.published?.url).toBe('https://example.com/p/1');
    expect(await screen.findByRole('link', { name: 'https://example.com/p/1' })).toBeTruthy();
  });

  it('refuses a link the domain rejects even if the browser parses it (T079-12)', async () => {
    const { user, fake } = setup(makeTask('scheduled', { id: 't' }));
    await user.click(await screen.findByRole('button', { name: 'Marcar publicada' }));
    const dialog = screen.getByRole('dialog', { name: 'Marcar publicada' });
    const link = within(dialog).getByRole('textbox', { name: 'Link de la publicación (opcional)' });
    await user.type(link, 'https://127.1/p');
    await user.click(within(dialog).getByRole('button', { name: 'Marcar publicada' }));
    expect(within(dialog).getByText('El link debe empezar por http:// o https://')).toBeTruthy();
    expect(fake.requests.filter((r) => r.path.endsWith('/publish'))).toEqual([]);
  });

  it('publishes straight from "Aprobada" with no link (US5-8)', async () => {
    const { user, fake } = setup(makeTask('approved', { id: 't' }));
    await user.click(await screen.findByRole('button', { name: 'Marcar publicada' }));
    const dialog = screen.getByRole('dialog', { name: 'Marcar publicada' });
    await user.click(within(dialog).getByRole('button', { name: 'Marcar publicada' }));
    await waitFor(() =>
      expect(fake.tasks()[0]).toMatchObject({ status: 'published', published: { url: null } }),
    );
  });

  it.each([
    ['schedule', 'approved', 'dialog', 'Programar'],
    ['publish', 'approved', 'dialog', 'Marcar publicada'],
    ['unschedule', 'scheduled', 'alertdialog', '¿Desprogramar la tarea?'],
  ] as const)('a %s move opens its dialog (FR-031)', async (action, status, role, name) => {
    setup(makeTask(status, { id: 't' }), action);
    expect(await screen.findByRole(role, { name })).toBeTruthy();
  });
});

describe('board drops to Programada / Publicada (FR-031)', () => {
  it('"Aprobada" → "Programada" opens the date dialog', async () => {
    fakeTaskServer([makeTask('approved', { id: 'a', title: 'Lista' })]);
    const store = createOfficeStore({ viewport: { width: 1280, height: 800 }, paused: true });
    store.getState().toggleBoard();
    renderWithClient(
      <>
        <Board store={store} />
        <TaskDetail store={store} />
      </>,
    );
    const card = (
      await screen.findByRole('button', { name: 'Lista', exact: true } as never)
    ).closest('li')!;
    const dt = { setData: () => {}, effectAllowed: '' };
    fireEvent.dragStart(card, { dataTransfer: dt });
    const column = screen.getByRole('list', { name: /^Programada/ }).parentElement!;
    fireEvent.drop(column, { dataTransfer: dt });
    expect(await screen.findByRole('dialog', { name: 'Programar' })).toBeTruthy();
  });
});
