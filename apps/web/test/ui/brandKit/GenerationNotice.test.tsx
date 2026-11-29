import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { EMPTY_BRAND_KIT, normalizeBrandKit, type BrandKit } from '@ai-hq/domain';
import { createOfficeStore } from '../../../src/state/store';
import { BrandKitButton } from '../../../src/ui/brandKit/BrandKitButton';
import { BrandKitDialog } from '../../../src/ui/brandKit/BrandKitDialog';
import { GenerationNotice } from '../../../src/ui/brandKit/GenerationNotice';
import { server } from '../../msw/server';
import { renderWithClient } from '../../renderWithClient';
import { COMPLETE_KIT, storedState } from '../../fixtures/brandKit';

afterEach(cleanup);

const newStore = () => createOfficeStore({ viewport: { width: 1280, height: 800 }, paused: true });

/** A server with one saved kit that PUT replaces (normalized), like the real one. */
function fakeServer(initial: unknown) {
  let current: unknown = initial;
  server.use(
    http.get('/api/brand-kit', () => HttpResponse.json(current as Record<string, unknown>)),
    http.put('/api/brand-kit', async ({ request }) => {
      current = storedState(normalizeBrandKit((await request.json()) as BrandKit));
      return HttpResponse.json(current as Record<string, unknown>);
    }),
  );
}

function renderOffice(store = newStore()) {
  renderWithClient(
    <>
      <GenerationNotice store={store} />
      <BrandKitButton store={store} />
      <BrandKitDialog store={store} />
    </>,
  );
  return { store, user: userEvent.setup() };
}

const notice = () => screen.queryByRole('region', { name: 'Generación bloqueada' });

describe('GenerationNotice (US3, FR-013a, FR-015)', () => {
  it('loading: a text without actions while the first read is pending', async () => {
    let release: (() => void) | null = null;
    server.use(
      http.get('/api/brand-kit', async () => {
        await new Promise<void>((resolve) => (release = resolve));
        return HttpResponse.json({ state: 'missing' });
      }),
    );
    renderOffice();
    expect(within(notice()!).getByText('Cargando brand kit…')).toBeTruthy();
    expect(within(notice()!).queryAllByRole('button')).toEqual([]);
    await waitFor(() => expect(release).not.toBeNull());
    release!();
    await screen.findByText('Generación bloqueada: crea tu brand kit');
  });

  it('missing: "crea tu brand kit", the collapsed list and "Completar brand kit" (US3-1)', async () => {
    renderOffice();
    const region = await screen.findByRole('region', { name: 'Generación bloqueada' });
    await within(region).findByText('Generación bloqueada: crea tu brand kit');
    const details = within(region).getByRole('group', { name: 'Qué falta' }) as HTMLDetailsElement;
    expect(details.open).toBe(false);
    expect(within(details).getByText('Qué falta (9)')).toBeTruthy();
    expect(within(region).getByRole('button', { name: 'Completar brand kit' })).toBeTruthy();
  });

  it('incomplete: lists what the saved kit lacks', async () => {
    fakeServer(storedState({ ...COMPLETE_KIT, pillars: [] }));
    renderOffice();
    await screen.findByText('Generación bloqueada: completa el brand kit');
    const details = within(notice()!).getByRole('group', { name: 'Qué falta' });
    expect(within(details).getByText('Qué falta (1)')).toBeTruthy();
    expect(within(details).getByText('Pilares de contenido')).toBeTruthy();
  });

  it('invalid: the errors and "Corregir brand kit", which opens an empty draft', async () => {
    fakeServer({
      state: 'invalid',
      issues: [
        { path: [], code: 'not_canonical', message: 'El brand kit guardado no está normalizado.' },
      ],
    });
    const { user, store } = renderOffice();
    await screen.findByText('Generación bloqueada: el brand kit guardado no es válido');
    expect(screen.getByText('El brand kit guardado no está normalizado.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Corregir brand kit' }));
    expect(store.getState().brandKitOpen).toBe(true);
    expect(
      ((await screen.findByRole('textbox', { name: 'Nicho' })) as HTMLInputElement).value,
    ).toBe('');
  });

  it('read_error: "Reintentar" reads again (US3-6)', async () => {
    let fail = true;
    server.use(
      http.get('/api/brand-kit', () =>
        fail
          ? HttpResponse.json({ error: 'read_failed' }, { status: 500 })
          : HttpResponse.json({ state: 'missing' }),
      ),
    );
    const { user } = renderOffice();
    await screen.findByText('Generación bloqueada: no se pudo cargar el brand kit');
    expect(within(notice()!).queryByRole('group', { name: 'Qué falta' })).toBeNull();
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    await screen.findByText('Generación bloqueada: crea tu brand kit');
  });

  it('complete: no notice', async () => {
    fakeServer(storedState(COMPLETE_KIT));
    renderOffice();
    await waitFor(() => expect(notice()).toBeNull());
  });

  it('a half-filled network next to a ready one shows no notice (US3-3)', async () => {
    fakeServer(
      storedState({
        ...COMPLETE_KIT,
        networks: {
          ...COMPLETE_KIT.networks,
          tiktok: {
            active: true,
            handle: '@mi.marca',
            objective: 'reach',
            frequency: 3,
            formats: [],
          },
        },
      }),
    );
    renderOffice();
    await waitFor(() => expect(notice()).toBeNull());
  });

  it('"Completar brand kit" opens the form focused on the first missing field (US3-2)', async () => {
    fakeServer(storedState({ ...COMPLETE_KIT, audience: '' }));
    const { user, store } = renderOffice();
    await user.click(await screen.findByRole('button', { name: 'Completar brand kit' }));
    expect(store.getState().brandKitFocus).toBe('missing');
    const audience = await screen.findByRole('textbox', { name: 'Audiencia' });
    await waitFor(() => expect(document.activeElement).toBe(audience));
  });

  it('with the brand complete and no active network, the focus goes to "Usar Instagram"', async () => {
    fakeServer(storedState({ ...COMPLETE_KIT, networks: EMPTY_BRAND_KIT.networks }));
    const { user } = renderOffice();
    await screen.findByText('Activa al menos una red');
    await user.click(screen.getByRole('button', { name: 'Completar brand kit' }));
    const checkbox = await screen.findByRole('checkbox', { name: 'Usar Instagram' });
    await waitFor(() => expect(document.activeElement).toBe(checkbox));
  });

  it('disappears after a save that completes the kit, without reloading, and comes back when a required field is removed (US3-4, US3-5)', async () => {
    fakeServer(storedState({ ...COMPLETE_KIT, ctas: [] }));
    const { user } = renderOffice();
    await user.click(await screen.findByRole('button', { name: 'Completar brand kit' }));
    const cta = await screen.findByRole('button', { name: 'Añadir CTA' });
    await user.click(cta);
    await user.type(screen.getByRole('textbox', { name: 'CTA 1' }), 'Guarda la receta');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    await screen.findByText('Brand kit guardado');
    await waitFor(() => expect(notice()).toBeNull());

    await user.click(screen.getByRole('button', { name: 'Quitar CTA 1' }));
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(notice()).not.toBeNull());
    expect(within(notice()!).getByText('Generación bloqueada: completa el brand kit')).toBeTruthy();
  });
});
