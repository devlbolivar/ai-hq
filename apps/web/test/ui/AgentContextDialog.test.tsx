import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { buildAgentContext, marketingTeam } from '@ai-hq/domain';
import { createOfficeStore } from '../../src/state/store';
import { AgentContextDialog } from '../../src/ui/AgentContextDialog';
import { BrandKitDialog } from '../../src/ui/brandKit/BrandKitDialog';
import { server } from '../msw/server';
import { renderWithClient } from '../renderWithClient';
import { COMPLETE_KIT, storedState } from '../fixtures/brandKit';

afterEach(cleanup);

const copywriter = marketingTeam.find((a) => a.id === 'copywriter')!;

function setup(response: () => Response) {
  let reads = 0;
  server.use(
    http.get('/api/brand-kit', () => {
      reads += 1;
      return response();
    }),
  );
  const store = createOfficeStore({ viewport: { width: 1280, height: 800 }, paused: true });
  store.getState().select('copywriter');
  renderWithClient(
    <>
      <AgentContextDialog store={store} />
      <BrandKitDialog store={store} />
    </>,
  );
  act(() => store.getState().openContext('copywriter'));
  return { store, user: userEvent.setup(), reads: () => reads };
}

const contextBox = () =>
  screen.findByRole('textbox', { name: 'Contexto para la IA' }) as Promise<HTMLTextAreaElement>;

describe('AgentContextDialog (US4, FR-018–FR-021)', () => {
  it('shows the read-only context of the agent: rule, brand block and its prompt (US4-1)', async () => {
    const { reads } = setup(() => HttpResponse.json(storedState(COMPLETE_KIT)));
    expect(screen.getByRole('dialog', { name: 'Contexto de Copywriter' })).toBeTruthy();
    const box = await contextBox();
    const expected = buildAgentContext(COMPLETE_KIT, copywriter.systemPrompt);
    expect(expected.ok).toBe(true);
    expect(box.value).toBe(expected.ok ? expected.text : '');
    expect(box.readOnly).toBe(true);
    expect(reads()).toBe(1);
  });

  it('uses the system prompt of the session after an edit (US4-4)', async () => {
    const { store } = setup(() => HttpResponse.json(storedState(COMPLETE_KIT)));
    await contextBox();
    act(() => store.getState().closeContext());
    act(() => {
      store
        .getState()
        .saveAgent('copywriter', { ...copywriter, systemPrompt: 'Escribe copys breves.' });
    });
    act(() => store.getState().openContext('copywriter'));
    await waitFor(async () =>
      expect((await contextBox()).value.endsWith('Escribe copys breves.')).toBe(true),
    );
  });

  it('reads the brand kit again on every open (US4-4)', async () => {
    let kit = COMPLETE_KIT;
    const { store, reads } = setup(() => HttpResponse.json(storedState(kit)));
    await contextBox();
    act(() => store.getState().closeContext());
    kit = { ...COMPLETE_KIT, niche: 'Repostería sin azúcar' };
    act(() => store.getState().openContext('copywriter'));
    await waitFor(async () =>
      expect((await contextBox()).value).toContain('Nicho: Repostería sin azúcar'),
    );
    expect(reads()).toBe(2);
  });

  it('blocked: shows the blocked reason instead of a context (US4-3)', async () => {
    setup(() => HttpResponse.json(storedState({ ...COMPLETE_KIT, ctas: [] })));
    const dialog = screen.getByRole('dialog', { name: 'Contexto de Copywriter' });
    expect(
      await within(dialog).findByText('Generación bloqueada: completa el brand kit'),
    ).toBeTruthy();
    expect(within(dialog).getByText('CTAs')).toBeTruthy();
    expect(within(dialog).queryByRole('textbox', { name: 'Contexto para la IA' })).toBeNull();
  });

  it('"Completar brand kit" closes the context and opens the form', async () => {
    const { store, user } = setup(() => HttpResponse.json({ state: 'missing' }));
    await user.click(await screen.findByRole('button', { name: 'Completar brand kit' }));
    expect(store.getState().contextAgentId).toBeNull();
    expect(store.getState().brandKitOpen).toBe(true);
    expect(store.getState().brandKitFocus).toBe('missing');
    expect(await screen.findByRole('dialog', { name: 'Brand kit' })).toBeTruthy();
  });

  it('"Cerrar" and Esc close it', async () => {
    const { store, user } = setup(() => HttpResponse.json(storedState(COMPLETE_KIT)));
    await contextBox();
    await user.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(store.getState().contextAgentId).toBeNull();
    act(() => store.getState().openContext('copywriter'));
    await contextBox();
    await user.keyboard('{Escape}');
    expect(store.getState().contextAgentId).toBeNull();
    expect(store.getState().selection.agentId).toBe('copywriter');
  });

  it('importing a complete kit from the blocked context shows the context right away', async () => {
    let current: unknown = {
      state: 'invalid',
      issues: [
        { path: [], code: 'not_canonical', message: 'El brand kit guardado no está normalizado.' },
      ],
    };
    server.use(
      http.post('/api/import', () => {
        current = storedState(COMPLETE_KIT);
        return HttpResponse.json({
          imported: ['brandKit'],
          brandKit: current as Record<string, unknown>,
        });
      }),
    );
    const { user } = setup(() => HttpResponse.json(current as Record<string, unknown>));
    const dialog = screen.getByRole('dialog', { name: 'Contexto de Copywriter' });
    await within(dialog).findByText('Generación bloqueada: el brand kit guardado no es válido');
    const file = new File(
      [
        JSON.stringify({
          format: 'ai-hq-export',
          version: 1,
          exportedAt: '2026-11-28T10:00:00.000Z',
          sections: { brandKit: COMPLETE_KIT },
        }),
      ],
      'kit.json',
      { type: 'application/json' },
    );
    await user.upload(dialog.querySelector<HTMLInputElement>('input[type="file"]')!, file);
    await user.click(await screen.findByRole('button', { name: 'Confirmar' }));
    expect(await contextBox()).toBeTruthy();
    expect(
      within(dialog).queryByText('Generación bloqueada: el brand kit guardado no es válido'),
    ).toBeNull();
  });
});
