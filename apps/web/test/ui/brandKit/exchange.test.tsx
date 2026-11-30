import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { IMPORT_MAX_BYTES } from '@ai-hq/shared';
import { createOfficeStore } from '../../../src/state/store';
import { BrandKitButton } from '../../../src/ui/brandKit/BrandKitButton';
import { BrandKitDialog } from '../../../src/ui/brandKit/BrandKitDialog';
import { GenerationNotice } from '../../../src/ui/brandKit/GenerationNotice';
import { server } from '../../msw/server';
import { renderWithClient } from '../../renderWithClient';
import { COMPLETE_KIT, INCOMPLETE_KIT, storedState } from '../../fixtures/brandKit';
import { makeTask } from '../../fixtures/contentTasks';
import { TASKS_QUERY_KEY, type TaskEnvelope } from '../../../src/api/contentTasks';

// The server exports v2 (004, FR-040); a file with an empty task list still only touches the kit.
const EXPORT = {
  format: 'ai-hq-export',
  version: 2,
  exportedAt: '2026-11-28T10:00:00.000Z',
  sections: { brandKit: COMPLETE_KIT, contentTasks: [] },
};

/** A 003 file (v1): only the brand kit. */
const EXPORT_V1 = {
  format: 'ai-hq-export',
  version: 1,
  exportedAt: '2026-11-28T10:00:00.000Z',
  sections: { brandKit: COMPLETE_KIT },
};

let downloads: { name: string; type: string }[] = [];

beforeEach(() => {
  downloads = [];
  URL.createObjectURL = vi.fn(() => 'blob:export');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    downloads.push({ name: this.download, type: this.href });
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const newStore = () => createOfficeStore({ viewport: { width: 1280, height: 800 }, paused: true });

function fakeServer(initial: unknown) {
  let current = initial;
  const posts: string[] = [];
  server.use(
    http.get('/api/brand-kit', () => HttpResponse.json(current as Record<string, unknown>)),
    http.get('/api/export', () =>
      HttpResponse.json(EXPORT, {
        headers: { 'content-disposition': 'attachment; filename="ai-hq-export-2026-11-28.json"' },
      }),
    ),
    http.post('/api/import', async ({ request }) => {
      posts.push(await request.text());
      current = storedState(COMPLETE_KIT);
      return HttpResponse.json({
        imported: ['brandKit'],
        brandKit: current as Record<string, unknown>,
      });
    }),
  );
  return posts;
}

async function openForm(store = newStore()) {
  const { client } = renderWithClient(
    <>
      <GenerationNotice store={store} />
      <BrandKitButton store={store} />
      <BrandKitDialog store={store} />
    </>,
  );
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Brand kit' }));
  await screen.findByRole('textbox', { name: 'Nicho' });
  return { store, user, client };
}

const fileInput = () => document.querySelector<HTMLInputElement>('input[type="file"]')!;
const jsonFile = (text: string) => new File([text], 'kit.json', { type: 'application/json' });

describe('Exportar JSON (US5-1, US5-2, FR-027)', () => {
  it('downloads ai-hq-export-AAAA-MM-DD.json with the saved kit', async () => {
    fakeServer(storedState(COMPLETE_KIT));
    const { user } = await openForm();
    await user.click(screen.getByRole('button', { name: 'Exportar JSON' }));
    await waitFor(() =>
      expect(downloads).toEqual([{ name: 'ai-hq-export-2026-11-28.json', type: 'blob:export' }]),
    );
    expect(screen.queryByText(/cambios sin guardar no están incluidos/)).toBeNull();
  });

  it('warns that unsaved changes are not included', async () => {
    fakeServer(storedState(COMPLETE_KIT));
    const { user } = await openForm();
    await user.type(screen.getByRole('textbox', { name: 'Nicho' }), ' x');
    await user.click(screen.getByRole('button', { name: 'Exportar JSON' }));
    expect(
      await screen.findByText('Exportado. Los cambios sin guardar no están incluidos.'),
    ).toBeTruthy();
  });
});

describe('Importar JSON (US5-3–US5-6, FR-028, FR-029)', () => {
  it('rejects a file over 32 MiB before reading it (004, FR-040a)', async () => {
    const posts = fakeServer(storedState(INCOMPLETE_KIT));
    const { user } = await openForm();
    const big = jsonFile('x');
    Object.defineProperty(big, 'size', { value: IMPORT_MAX_BYTES + 1 });
    const read = vi.spyOn(big, 'text');
    await user.upload(fileInput(), big);
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText('Archivo demasiado grande (máximo 32 MB)')).toBeTruthy();
    expect(read).not.toHaveBeenCalled();
    expect(posts).toEqual([]);
  });

  it('lists the errors of an invalid file without asking for confirmation', async () => {
    const posts = fakeServer(storedState(INCOMPLETE_KIT));
    const { user } = await openForm();
    await user.upload(fileInput(), jsonFile('esto no es json'));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(posts).toEqual([]);
  });

  it('names the field of each import error', async () => {
    fakeServer(storedState(INCOMPLETE_KIT));
    const { user } = await openForm();
    const bad = {
      ...EXPORT,
      sections: { brandKit: { ...COMPLETE_KIT, voice: { ...COMPLETE_KIT.voice, tono: 'x' } } },
    };
    await user.upload(fileInput(), jsonFile(JSON.stringify(bad)));
    const alert = await screen.findByRole('alert');
    expect(
      within(alert).getByText('sections.brandKit.voice.tono: Campo desconocido.'),
    ).toBeTruthy();
  });

  it('a valid file asks to replace (mentioning unsaved changes), imports and hydrates the form', async () => {
    const posts = fakeServer(storedState(INCOMPLETE_KIT));
    const { user } = await openForm();
    await user.type(screen.getByRole('textbox', { name: 'Audiencia' }), 'borrador');
    await user.upload(fileInput(), jsonFile(JSON.stringify(EXPORT_V1)));
    const confirm = await screen.findByRole('alertdialog', {
      name: '¿Sustituir el brand kit actual?',
    });
    expect(
      within(confirm).getByText('Hay cambios sin guardar en el formulario que se descartarán.'),
    ).toBeTruthy();
    await user.click(within(confirm).getByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByText('Brand kit importado')).toBeTruthy();
    expect(posts).toEqual([JSON.stringify(EXPORT_V1)]);
    expect((screen.getByRole('textbox', { name: 'Nicho' }) as HTMLInputElement).value).toBe(
      COMPLETE_KIT.niche,
    );
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Generación bloqueada' })).toBeNull(),
    );
  });

  it('cancelling the confirmation changes nothing', async () => {
    const posts = fakeServer(storedState(INCOMPLETE_KIT));
    const { user } = await openForm();
    await user.upload(fileInput(), jsonFile(JSON.stringify(EXPORT_V1)));
    const confirm = await screen.findByRole('alertdialog', {
      name: '¿Sustituir el brand kit actual?',
    });
    expect(within(confirm).queryByText(/cambios sin guardar/)).toBeNull();
    await user.click(within(confirm).getByRole('button', { name: 'Cancelar' }));
    expect(posts).toEqual([]);
    expect((screen.getByRole('textbox', { name: 'Nicho' }) as HTMLInputElement).value).toBe(
      INCOMPLETE_KIT.niche,
    );
  });

  it('lists the errors of a server 400', async () => {
    fakeServer(storedState(INCOMPLETE_KIT));
    server.use(
      http.post('/api/import', () =>
        HttpResponse.json(
          {
            error: 'invalid_export',
            issues: [
              {
                path: ['sections', 'brandKit', 'niche'],
                code: 'too_long',
                message: 'Nicho: máximo 120 caracteres.',
              },
            ],
          },
          { status: 400 },
        ),
      ),
    );
    const { user } = await openForm();
    await user.upload(fileInput(), jsonFile(JSON.stringify(EXPORT_V1)));
    await user.click(await screen.findByRole('button', { name: 'Confirmar' }));
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText('Nicho: máximo 120 caracteres.')).toBeTruthy();
  });

  it('"Importar JSON" from the notice in the invalid state runs the same flow (FR-015)', async () => {
    const posts = fakeServer({
      state: 'invalid',
      issues: [
        { path: [], code: 'not_canonical', message: 'El brand kit guardado no está normalizado.' },
      ],
    });
    renderWithClient(<GenerationNotice store={newStore()} />);
    const user = userEvent.setup();
    const notice = await screen.findByRole('region', { name: 'Generación bloqueada' });
    await within(notice).findByText('Generación bloqueada: el brand kit guardado no es válido');
    expect(within(notice).getByRole('button', { name: 'Importar JSON' })).toBeTruthy();
    await user.upload(
      notice.querySelector<HTMLInputElement>('input[type="file"]')!,
      jsonFile(JSON.stringify(EXPORT_V1)),
    );
    await user.click(await screen.findByRole('button', { name: 'Confirmar' }));
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Generación bloqueada' })).toBeNull(),
    );
    expect(posts).toHaveLength(1);
  });
});

describe('export/import v2 (004, FR-040, ui-contract "Import/export")', () => {
  // Stored tasks carry server UUIDs (data-model ContentTask.id).
  const task = makeTask('brief', {
    id: '1b4e28ba-2fa1-4d3b-a3f5-ef19b5a7633b',
    title: 'Importada',
  });
  const other = { ...task, id: '6fa459ea-ee8a-4ca4-894e-db77e160355e' };
  const v2 = (sections: Record<string, unknown>) =>
    JSON.stringify({ format: 'ai-hq-export', version: 2, exportedAt: EXPORT.exportedAt, sections });

  it('"Exportar JSON" saves compact JSON (no indentation, FR-040a)', async () => {
    fakeServer(storedState(COMPLETE_KIT));
    let saved: Blob | null = null;
    URL.createObjectURL = vi.fn((blob: Blob) => {
      saved = blob;
      return 'blob:export';
    });
    const { user } = await openForm();
    await user.click(screen.getByRole('button', { name: 'Exportar JSON' }));
    await waitFor(() => expect(saved).not.toBeNull());
    const text = await saved!.text();
    expect(text).toBe(JSON.stringify(JSON.parse(text)));
    expect(text).not.toContain('\n');
  });

  it.each([
    [{ contentTasks: [{ task }] }, '¿Sustituir todas las tareas (1)?'],
    [
      { brandKit: COMPLETE_KIT, contentTasks: [{ task }, { task: other }] },
      '¿Sustituir el brand kit y todas las tareas (2)?',
    ],
    [{ brandKit: COMPLETE_KIT }, '¿Sustituir el brand kit actual?'],
  ])('asks what will be replaced (%#)', async (sections, message) => {
    fakeServer(storedState(COMPLETE_KIT));
    const { user } = await openForm();
    await user.upload(fileInput(), jsonFile(v2(sections)));
    expect(await screen.findByRole('alertdialog', { name: message })).toBeTruthy();
  });

  it('after importing tasks the task list is refreshed', async () => {
    fakeServer(storedState(COMPLETE_KIT));
    server.use(
      http.post('/api/import', () =>
        HttpResponse.json({ imported: ['contentTasks'], contentTasks: [{ task, revision: 1 }] }),
      ),
    );
    const { user, client } = await openForm();
    client.setQueryData(TASKS_QUERY_KEY, []);
    await user.upload(fileInput(), jsonFile(v2({ contentTasks: [{ task }] })));
    await user.click(await screen.findByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByText('Tareas importadas')).toBeTruthy();
    await waitFor(() =>
      expect(client.getQueryData<TaskEnvelope[]>(TASKS_QUERY_KEY)?.map((e) => e.task.id)).toEqual([
        task.id,
      ]),
    );
  });
});
