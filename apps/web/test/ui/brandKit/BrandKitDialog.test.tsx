import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { normalizeBrandKit, type BrandKit } from '@ai-hq/domain';
import { BRAND_KIT_QUERY_KEY, useBrandKit } from '../../../src/api/brandKit';
import { createOfficeStore } from '../../../src/state/store';
import { BrandKitDialog } from '../../../src/ui/brandKit/BrandKitDialog';
import { BrandKitButton } from '../../../src/ui/brandKit/BrandKitButton';
import { server } from '../../msw/server';
import { renderWithClient } from '../../renderWithClient';
import { COMPLETE_KIT, INCOMPLETE_KIT, storedState } from '../../fixtures/brandKit';

afterEach(cleanup);

const newStore = () => createOfficeStore({ viewport: { width: 1280, height: 800 }, paused: true });

function respondWith(body: Parameters<typeof HttpResponse.json>[0]) {
  server.use(http.get('/api/brand-kit', () => HttpResponse.json(body)));
}

/** Echoes a valid PUT as the stored (normalized) state, like the server. */
function acceptSaves(seen: BrandKit[] = []) {
  server.use(
    http.put('/api/brand-kit', async ({ request }) => {
      const kit = (await request.json()) as BrandKit;
      seen.push(kit);
      const saved = storedState(normalizeBrandKit(kit));
      server.use(http.get('/api/brand-kit', () => HttpResponse.json(saved)));
      return HttpResponse.json(saved);
    }),
  );
  return seen;
}

async function openDialog(store = newStore()) {
  const view = renderWithClient(
    <>
      <BrandKitButton store={store} />
      <BrandKitDialog store={store} />
    </>,
  );
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Brand kit' }));
  const dialog = await screen.findByRole('dialog', { name: 'Brand kit' });
  await within(dialog).findByRole('textbox', { name: 'Nicho' });
  return { ...view, store, user, dialog };
}

const textbox = (name: string) => screen.getByRole('textbox', { name }) as HTMLInputElement;

describe('BrandKitDialog — brand fields (US1, FR-001–FR-008)', () => {
  it('first run: empty form, "Incompleto" and the list of what is missing (US1-1)', async () => {
    await openDialog();
    expect(textbox('Nicho').value).toBe('');
    const status = screen.getByRole('status', { name: 'Estado del brand kit' });
    expect(within(status).getByText('Incompleto')).toBeTruthy();
    const missing = within(status).getByRole('list', { hidden: true });
    expect(within(missing).getAllByRole('listitem', { hidden: true })[0]!.textContent).toBe(
      'Nicho',
    );
  });

  it('opens with a refetch and hydrates the draft with that read', async () => {
    let reads = 0;
    server.use(
      http.get('/api/brand-kit', () => {
        reads += 1;
        return HttpResponse.json(reads === 1 ? { state: 'missing' } : storedState(COMPLETE_KIT));
      }),
    );
    const store = newStore();
    const { client, user } = renderWithClientAndPrime(store);
    await waitFor(() =>
      expect(client.getQueryData(BRAND_KIT_QUERY_KEY)).toEqual({ state: 'missing' }),
    );
    await user.click(screen.getByRole('button', { name: 'Brand kit' }));
    await waitFor(() => expect(textbox('Nicho').value).toBe(COMPLETE_KIT.niche));
    expect(reads).toBe(2);
  });

  it('shows every brand field with the saved values in order, and "(principal)" on the first language', async () => {
    respondWith(storedState({ ...COMPLETE_KIT, languages: ['es', 'en'] }));
    await openDialog();
    expect(textbox('Audiencia').value).toBe(COMPLETE_KIT.audience);
    expect(textbox('Voz y tono').value).toBe(COMPLETE_KIT.voice.description);
    expect(textbox('Ejemplo «sí» 2').value).toBe('¡A la mesa!');
    expect(textbox('Ejemplo «no» 1').value).toBe('Compra ya');
    expect(
      within(screen.getByRole('group', { name: 'Pilares de contenido' }))
        .getAllByRole('textbox')
        .map((b) => (b as HTMLInputElement).value),
    ).toEqual(COMPLETE_KIT.pillars);
    expect(textbox('CTA 2').value).toBe('Comparte con tu familia');
    expect(textbox('Palabra prohibida 1').value).toBe('milagro');
    expect(textbox('Link 1: dirección').value).toBe('https://ejemplo.com');
    expect(textbox('Link 1: etiqueta').value).toBe('Web');
    const languages = screen.getByRole('group', { name: 'Idiomas' });
    expect(within(languages).getByText('Español (principal)')).toBeTruthy();
    expect(within(languages).getByText('Inglés')).toBeTruthy();
    const add = screen.getByRole('combobox', { name: 'Añadir idioma' }) as HTMLSelectElement;
    expect([...add.options].map((o) => o.text)).not.toContain('Español');
  });

  it('recomputes "Completo/Incompleto" while editing, without saving', async () => {
    respondWith(storedState(COMPLETE_KIT));
    const { user, client } = await openDialog();
    const status = screen.getByRole('status', { name: 'Estado del brand kit' });
    expect(within(status).getByText('Completo')).toBeTruthy();
    await user.clear(textbox('Nicho'));
    expect(within(status).getByText('Incompleto')).toBeTruthy();
    expect(client.getQueryData(BRAND_KIT_QUERY_KEY)).toEqual(storedState(COMPLETE_KIT));
  });

  it('saves: "Brand kit guardado", the cache gets the stored state and the draft the normalized kit', async () => {
    respondWith(storedState(INCOMPLETE_KIT));
    const seen = acceptSaves();
    const { user, client } = await openDialog();
    await user.type(textbox('Audiencia'), '  Familias  ');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Brand kit guardado')).toBeTruthy();
    expect(seen[0]!.audience).toBe('  Familias  ');
    expect(client.getQueryData(BRAND_KIT_QUERY_KEY)).toMatchObject({
      state: 'stored',
      brandKit: { audience: 'Familias' },
    });
    expect(textbox('Audiencia').value).toBe('Familias');
  });

  it('a partial save keeps what was written (US1-4)', async () => {
    const seen = acceptSaves();
    const { user } = await openDialog();
    await user.type(textbox('Nicho'), 'Cocina');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Brand kit guardado')).toBeTruthy();
    expect(seen[0]!.niche).toBe('Cocina');
    expect(
      within(screen.getByRole('status', { name: 'Estado del brand kit' })).getByText('Incompleto'),
    ).toBeTruthy();
  });

  it('invalid values: nothing is sent, errors next to their field, focus on the first one (US1-5)', async () => {
    respondWith(
      storedState({
        ...INCOMPLETE_KIT,
        pillars: ['Recetas'],
        links: [{ url: 'https://a.com', label: '' }],
      }),
    );
    const seen = acceptSaves();
    const { user } = await openDialog();
    await user.clear(textbox('Link 1: dirección'));
    await user.type(textbox('Link 1: dirección'), 'ejemplo.com');
    await user.click(screen.getByRole('button', { name: 'Añadir pilar' }));
    await user.type(textbox('Pilar 2'), ' recetas ');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(seen).toEqual([]);
    const pillar = textbox('Pilar 2');
    expect(pillar.getAttribute('aria-invalid')).toBe('true');
    expect(textbox('Link 1: dirección').getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(pillar);
  });

  it('leaves validation to the domain: the form does not use native constraint validation', async () => {
    const { dialog } = await openDialog();
    expect(dialog.querySelector('form')!.noValidate).toBe(true);
  });

  it('server 400: errors next to each field with the original indices, focus on the first', async () => {
    respondWith(storedState({ ...INCOMPLETE_KIT, ctas: ['Uno', 'Dos'] }));
    server.use(
      http.put('/api/brand-kit', () =>
        HttpResponse.json(
          {
            error: 'invalid_brand_kit',
            issues: [
              { path: ['ctas', 1], code: 'too_long', message: 'CTA 2: máximo 120 caracteres.' },
            ],
          },
          { status: 400 },
        ),
      ),
    );
    const { user } = await openDialog();
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(textbox('CTA 2').getAttribute('aria-invalid')).toBe('true'));
    expect(screen.getByText('CTA 2: máximo 120 caracteres.')).toBeTruthy();
    expect(document.activeElement).toBe(textbox('CTA 2'));
  });

  it('save failure: "No se pudo guardar" + "Reintentar", the draft is kept', async () => {
    let fail = true;
    server.use(
      http.put('/api/brand-kit', async ({ request }) =>
        fail
          ? HttpResponse.json({ error: 'write_failed' }, { status: 500 })
          : HttpResponse.json(storedState(normalizeBrandKit((await request.json()) as BrandKit))),
      ),
    );
    const { user } = await openDialog();
    await user.type(textbox('Nicho'), 'Cocina');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('No se pudo guardar')).toBeTruthy();
    expect(textbox('Nicho').value).toBe('Cocina');
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('Brand kit guardado')).toBeTruthy();
  });

  it('shows banned word warnings next to the field and still saves', async () => {
    respondWith(
      storedState({ ...INCOMPLETE_KIT, bannedWords: ['gratis'], ctas: ['Pruébalo GRATIS.'] }),
    );
    const seen = acceptSaves();
    const { user } = await openDialog();
    const cta = textbox('CTA 1');
    const described = (cta.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent);
    expect(described).toContain('Contiene la palabra prohibida «gratis»');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Brand kit guardado')).toBeTruthy();
    expect(seen).toHaveLength(1);
  });

  it('"Guardar" is disabled while the save is pending', async () => {
    let release: () => void = () => undefined;
    server.use(
      http.put('/api/brand-kit', async () => {
        await new Promise<void>((resolve) => (release = resolve));
        return HttpResponse.json(storedState(INCOMPLETE_KIT));
      }),
    );
    const { user } = await openDialog();
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() =>
      expect((screen.getByRole('button', { name: 'Guardar' }) as HTMLButtonElement).disabled).toBe(
        true,
      ),
    );
    act(() => release());
    await waitFor(() =>
      expect((screen.getByRole('button', { name: 'Guardar' }) as HTMLButtonElement).disabled).toBe(
        false,
      ),
    );
  });
});

describe('BrandKitDialog — final review fixes', () => {
  it('edits made while a save is pending are kept (the response does not overwrite them)', async () => {
    let release: (() => void) | null = null;
    server.use(
      http.put('/api/brand-kit', async ({ request }) => {
        const kit = (await request.json()) as BrandKit;
        await new Promise<void>((resolve) => (release = resolve));
        return HttpResponse.json(storedState(normalizeBrandKit(kit)));
      }),
    );
    const { user } = await openDialog();
    await user.type(textbox('Nicho'), 'Café');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(release).not.toBeNull());
    await user.clear(textbox('Nicho'));
    await user.type(textbox('Nicho'), 'Té');
    act(() => release!());
    expect(await screen.findByText('Brand kit guardado')).toBeTruthy();
    expect(textbox('Nicho').value).toBe('Té');
    await user.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(
      screen.getByRole('alertdialog', { name: '¿Descartar los cambios sin guardar?' }),
    ).toBeTruthy();
  });

  it('over-long text is not cut: the save is blocked with the reason (FR-006)', async () => {
    const seen = acceptSaves();
    const { user } = await openDialog();
    await user.click(textbox('Nicho'));
    await user.paste('n'.repeat(121));
    expect(textbox('Nicho').value).toHaveLength(121);
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(textbox('Nicho').getAttribute('aria-invalid')).toBe('true');
    expect(seen).toEqual([]);
  });

  it('a saved niche with a line break is shown whole', async () => {
    respondWith(storedState({ ...INCOMPLETE_KIT, niche: 'Cocina\nvegana' }));
    await openDialog();
    expect(textbox('Nicho').tagName).toBe('TEXTAREA');
    expect(textbox('Nicho').value).toBe('Cocina\nvegana');
  });

  it('a list-level server error is linked to the list control and gets the focus', async () => {
    server.use(
      http.put('/api/brand-kit', () =>
        HttpResponse.json(
          {
            error: 'invalid_brand_kit',
            issues: [
              { path: ['languages'], code: 'too_many', message: 'Idiomas: máximo 6 elementos.' },
            ],
          },
          { status: 400 },
        ),
      ),
    );
    const { user } = await openDialog();
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    const select = screen.getByRole('combobox', { name: 'Añadir idioma' });
    await waitFor(() => expect(document.activeElement).toBe(select));
    const described = (select.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent);
    expect(described).toContain('Idiomas: máximo 6 elementos.');
  });

  it('a format error is linked to the formats of its network', async () => {
    respondWith(storedState(COMPLETE_KIT));
    server.use(
      http.put('/api/brand-kit', () =>
        HttpResponse.json(
          {
            error: 'invalid_brand_kit',
            issues: [
              {
                path: ['networks', 'instagram', 'formats', 1],
                code: 'duplicate',
                message: 'Instagram: formato repetido.',
              },
            ],
          },
          { status: 400 },
        ),
      ),
    );
    const { user } = await openDialog();
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    const reel = within(
      screen.getByRole('group', { name: 'Instagram: formatos preferidos' }),
    ).getByRole('checkbox', { name: 'Reel' });
    await waitFor(() => expect(document.activeElement).toBe(reel));
    const described = (reel.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent);
    expect(described).toContain('Instagram: formato repetido.');
  });
});

describe('BrandKitDialog — closing and keyboard (US1-6, US1-7, FR-030, FR-031)', () => {
  it('focuses Nicho when opened from the button', async () => {
    await openDialog();
    expect(document.activeElement).toBe(textbox('Nicho'));
  });

  it('"Cerrar" without changes closes and returns the focus to "Brand kit"', async () => {
    const { user, store } = await openDialog();
    await user.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(store.getState().brandKitOpen).toBe(false);
    expect(screen.queryByRole('dialog', { name: 'Brand kit' })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Brand kit' }));
  });

  it('closing with unsaved changes asks; "Cancelar" keeps editing, "Confirmar" discards', async () => {
    const seen = acceptSaves();
    const { user, store } = await openDialog();
    await user.type(textbox('Nicho'), 'Cocina');
    await user.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(
      screen.getByRole('alertdialog', { name: '¿Descartar los cambios sin guardar?' }),
    ).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(store.getState().brandKitOpen).toBe(true);
    expect(textbox('Nicho').value).toBe('Cocina');
    await user.click(screen.getByRole('button', { name: 'Cerrar' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(store.getState().brandKitOpen).toBe(false);
    expect(seen).toEqual([]);
  });

  it('Esc closes the form (with confirmation when dirty) without deselecting the agent', async () => {
    const store = newStore();
    store.getState().select('copywriter');
    const { user } = await openDialog(store);
    await user.keyboard('{Escape}');
    expect(store.getState().brandKitOpen).toBe(false);
    expect(store.getState().selection.agentId).toBe('copywriter');

    await user.click(screen.getByRole('button', { name: 'Brand kit' }));
    await screen.findByRole('dialog', { name: 'Brand kit' });
    await user.type(await screen.findByRole('textbox', { name: 'Nicho' }), 'x');
    await user.keyboard('{Escape}');
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(store.getState().brandKitOpen).toBe(true);
  });

  it('a read failure on open shows "No se pudo cargar" with "Reintentar"', async () => {
    let fail = true;
    server.use(
      http.get('/api/brand-kit', () =>
        fail
          ? HttpResponse.json({ error: 'read_failed' }, { status: 500 })
          : HttpResponse.json({ state: 'missing' }),
      ),
    );
    const store = newStore();
    renderWithClient(<BrandKitDialog store={store} />);
    act(() => store.getState().openBrandKit());
    expect(await screen.findByText('No se pudo cargar el brand kit')).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'Nicho' })).toBeNull();
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('textbox', { name: 'Nicho' })).toBeTruthy();
  });
});

function renderWithClientAndPrime(store: ReturnType<typeof newStore>) {
  // A component that reads the brand kit first, as the office notice will.
  const view = renderWithClient(
    <>
      <BrandKitButton store={store} />
      <PrimeQuery />
      <BrandKitDialog store={store} />
    </>,
  );
  return { ...view, user: userEvent.setup() };
}

function PrimeQuery() {
  useBrandKit();
  return null;
}
