import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { http, HttpResponse } from 'msw';
import { AppProviders, createQueryClient } from '../../src/AppProviders';
import {
  BRAND_KIT_QUERY_KEY,
  brandKitStatusFromCache,
  brandKitUiState,
  useBrandKit,
  useImport,
  useRefreshBrandKit,
  useSaveBrandKit,
} from '../../src/api/brandKit';
import { server } from '../msw/server';
import { COMPLETE_KIT, INCOMPLETE_KIT, storedState } from '../fixtures/brandKit';

afterEach(cleanup);

function wrapper() {
  const client = createQueryClient();
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <AppProviders queryClient={client}>{children}</AppProviders>
  );
  return { client, Wrapper };
}

function useUiState() {
  return brandKitUiState(useBrandKit());
}

async function uiStateFor(response: () => Response) {
  server.use(http.get('/api/brand-kit', response));
  const { Wrapper } = wrapper();
  const { result } = renderHook(useUiState, { wrapper: Wrapper });
  expect(result.current.status).toBe('loading');
  await waitFor(() => expect(result.current.status).not.toBe('loading'));
  return result.current;
}

describe('useBrandKit + brandKitUiState (data-model "Estado del brand kit en la web")', () => {
  it('missing', async () => {
    expect((await uiStateFor(() => HttpResponse.json({ state: 'missing' }))).status).toBe(
      'missing',
    );
  });

  it('incomplete and complete carry the stored state', async () => {
    const incomplete = await uiStateFor(() => HttpResponse.json(storedState(INCOMPLETE_KIT)));
    expect(incomplete).toMatchObject({
      status: 'incomplete',
      stored: { brandKit: INCOMPLETE_KIT },
    });
    const complete = await uiStateFor(() => HttpResponse.json(storedState(COMPLETE_KIT)));
    expect(complete).toMatchObject({ status: 'complete', stored: { brandKit: COMPLETE_KIT } });
  });

  it('invalid carries the issues', async () => {
    const issues = [
      { path: [], code: 'not_canonical', message: 'El brand kit guardado no está normalizado.' },
    ];
    expect(await uiStateFor(() => HttpResponse.json({ state: 'invalid', issues }))).toEqual({
      status: 'invalid',
      issues,
    });
  });

  it('read_error on a 5xx, on a network error and on a response that breaks the contract', async () => {
    expect(
      (await uiStateFor(() => HttpResponse.json({ error: 'read_failed' }, { status: 500 }))).status,
    ).toBe('read_error');
    expect((await uiStateFor(() => HttpResponse.error())).status).toBe('read_error');
    expect(
      (await uiStateFor(() => HttpResponse.json({ state: 'stored', brandKit: {} }))).status,
    ).toBe('read_error');
  });

  it('does not retry automatically', async () => {
    let calls = 0;
    await uiStateFor(() => {
      calls += 1;
      return HttpResponse.json({ error: 'read_failed' }, { status: 500 });
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(calls).toBe(1);
  });
});

describe('useSaveBrandKit (FR-008, FR-024, research R7)', () => {
  it('on 200 writes the stored state to the cache', async () => {
    let body: unknown = null;
    server.use(
      http.put('/api/brand-kit', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(storedState(COMPLETE_KIT));
      }),
    );
    const { client, Wrapper } = wrapper();
    const { result } = renderHook(() => ({ save: useSaveBrandKit(), ui: useUiState() }), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(result.current.ui.status).toBe('missing'));
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.save.mutateAsync(COMPLETE_KIT);
    });
    expect(body).toEqual(COMPLETE_KIT);
    expect(outcome).toEqual({ ok: true, state: storedState(COMPLETE_KIT) });
    expect(client.getQueryData(BRAND_KIT_QUERY_KEY)).toEqual(storedState(COMPLETE_KIT));
    await waitFor(() => expect(result.current.ui.status).toBe('complete'));
  });

  it('on 400 returns the issues and leaves the cache alone', async () => {
    const issues = [
      { path: ['links', 0, 'url'], code: 'invalid_url', message: 'Link 1: dirección no válida' },
    ];
    server.use(
      http.put('/api/brand-kit', () =>
        HttpResponse.json({ error: 'invalid_brand_kit', issues }, { status: 400 }),
      ),
    );
    const { client, Wrapper } = wrapper();
    const { result } = renderHook(() => ({ save: useSaveBrandKit(), ui: useUiState() }), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(result.current.ui.status).toBe('missing'));
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.save.mutateAsync(COMPLETE_KIT);
    });
    expect(outcome).toEqual({ ok: false, issues });
    expect(client.getQueryData(BRAND_KIT_QUERY_KEY)).toEqual({ state: 'missing' });
  });

  it('rejects on a write failure and exposes isPending while it runs', async () => {
    let release: () => void = () => undefined;
    server.use(
      http.put('/api/brand-kit', async () => {
        await new Promise<void>((resolve) => (release = resolve));
        return HttpResponse.json({ error: 'write_failed' }, { status: 500 });
      }),
    );
    const { Wrapper } = wrapper();
    const { result } = renderHook(useSaveBrandKit, { wrapper: Wrapper });
    let failure: Promise<unknown> = Promise.resolve();
    act(() => {
      failure = result.current.mutateAsync(COMPLETE_KIT).catch((error: unknown) => error);
    });
    await waitFor(() => expect(result.current.isPending).toBe(true));
    release();
    expect(await failure).toBeInstanceOf(Error);
    await waitFor(() => expect(result.current.isPending).toBe(false));
  });

  it('a GET started before the save does not overwrite the saved state', async () => {
    let releaseGet: (() => void) | null = null;
    let gets = 0;
    let staleAnswered = false;
    server.use(
      http.get('/api/brand-kit', async () => {
        gets += 1;
        if (gets === 2) {
          await new Promise<void>((resolve) => (releaseGet = resolve));
          staleAnswered = true;
        }
        return HttpResponse.json({ state: 'missing' });
      }),
      http.put('/api/brand-kit', () => HttpResponse.json(storedState(COMPLETE_KIT))),
    );
    const { client, Wrapper } = wrapper();
    const { result } = renderHook(() => ({ save: useSaveBrandKit(), query: useBrandKit() }), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(result.current.query.isSuccess).toBe(true));
    act(() => void result.current.query.refetch());
    await waitFor(() => expect(releaseGet).not.toBeNull());
    await act(async () => {
      await result.current.save.mutateAsync(COMPLETE_KIT);
    });
    releaseGet!();
    // Wait until the stale response has really arrived and nothing is fetching any more.
    await waitFor(() => expect(staleAnswered).toBe(true));
    await waitFor(() => expect(client.isFetching()).toBe(0));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(client.getQueryData(BRAND_KIT_QUERY_KEY)).toEqual(storedState(COMPLETE_KIT));
  });
});

describe('useImport (FR-028)', () => {
  it('posts the file text and writes the imported state to the cache', async () => {
    let body = '';
    server.use(
      http.post('/api/import', async ({ request }) => {
        body = await request.text();
        return HttpResponse.json({ imported: ['brandKit'], brandKit: storedState(INCOMPLETE_KIT) });
      }),
    );
    const { client, Wrapper } = wrapper();
    const { result } = renderHook(useImport, { wrapper: Wrapper });
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.mutateAsync('{"format":"ai-hq-export"}');
    });
    expect(body).toBe('{"format":"ai-hq-export"}');
    expect(outcome).toEqual({
      ok: true,
      imported: ['brandKit'],
      brandKit: storedState(INCOMPLETE_KIT),
      contentTasks: null,
    });
    expect(client.getQueryData(BRAND_KIT_QUERY_KEY)).toEqual(storedState(INCOMPLETE_KIT));
  });

  it('a v2 import with only tasks leaves the cached brand kit untouched (004, FR-040)', async () => {
    server.use(
      http.post('/api/import', () =>
        HttpResponse.json({ imported: ['contentTasks'], contentTasks: [] }),
      ),
    );
    const { client, Wrapper } = wrapper();
    client.setQueryData(BRAND_KIT_QUERY_KEY, storedState(COMPLETE_KIT));
    const { result } = renderHook(useImport, { wrapper: Wrapper });
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.mutateAsync('{}');
    });
    expect(outcome).toEqual({
      ok: true,
      imported: ['contentTasks'],
      brandKit: null,
      contentTasks: [],
    });
    expect(client.getQueryData(BRAND_KIT_QUERY_KEY)).toEqual(storedState(COMPLETE_KIT));
  });

  it('returns the issues of an invalid export', async () => {
    const issues = [{ path: [], code: 'invalid_format', message: 'No es un export de AI HQ.' }];
    server.use(
      http.post('/api/import', () =>
        HttpResponse.json({ error: 'invalid_export', issues }, { status: 400 }),
      ),
    );
    const { Wrapper } = wrapper();
    const { result } = renderHook(useImport, { wrapper: Wrapper });
    let outcome: unknown;
    await act(async () => {
      outcome = await result.current.mutateAsync('{}');
    });
    expect(outcome).toEqual({ ok: false, issues });
  });
});

describe('brandKitStatusFromCache (test hook)', () => {
  it('follows the cached query: loading, then the state of the response', async () => {
    server.use(http.get('/api/brand-kit', () => HttpResponse.json(storedState(INCOMPLETE_KIT))));
    const { client, Wrapper } = wrapper();
    expect(brandKitStatusFromCache(client)).toBe('loading');
    renderHook(useBrandKit, { wrapper: Wrapper });
    await waitFor(() => expect(brandKitStatusFromCache(client)).toBe('incomplete'));
    client.setQueryData(BRAND_KIT_QUERY_KEY, storedState(COMPLETE_KIT));
    expect(brandKitStatusFromCache(client)).toBe('complete');
    client.setQueryData(BRAND_KIT_QUERY_KEY, { state: 'missing' });
    expect(brandKitStatusFromCache(client)).toBe('missing');
  });

  it('read_error after a failed read', async () => {
    server.use(
      http.get('/api/brand-kit', () =>
        HttpResponse.json({ error: 'read_failed' }, { status: 500 }),
      ),
    );
    const { client, Wrapper } = wrapper();
    renderHook(useBrandKit, { wrapper: Wrapper });
    await waitFor(() => expect(brandKitStatusFromCache(client)).toBe('read_error'));
  });
});

describe('useRefreshBrandKit', () => {
  it('a write that cancels the read resolves it with the saved state, not an error', async () => {
    let releaseGet: (() => void) | null = null;
    server.use(
      http.get('/api/brand-kit', async () => {
        await new Promise<void>((resolve) => (releaseGet = resolve));
        return HttpResponse.json({ state: 'missing' });
      }),
      http.put('/api/brand-kit', () => HttpResponse.json(storedState(COMPLETE_KIT))),
    );
    const { Wrapper } = wrapper();
    const { result } = renderHook(
      () => ({ refresh: useRefreshBrandKit(), save: useSaveBrandKit() }),
      { wrapper: Wrapper },
    );
    const read = result.current.refresh();
    await waitFor(() => expect(releaseGet).not.toBeNull());
    await act(async () => {
      await result.current.save.mutateAsync(COMPLETE_KIT);
    });
    await expect(read).resolves.toEqual(storedState(COMPLETE_KIT));
    releaseGet!();
  });
});
