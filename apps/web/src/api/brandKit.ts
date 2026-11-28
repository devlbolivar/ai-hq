import {
  isCancelledError,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type UseQueryResult,
} from '@tanstack/react-query';
import type { BrandKit } from '@ai-hq/domain';
import {
  brandKitResponseSchema,
  importResponseSchema,
  invalidResponseSchema,
  storedStateSchema,
  type BrandKitResponse,
  type Issue,
  type StoredState,
} from '@ai-hq/shared';
import { ApiError, parseBody, request } from './client';

export const BRAND_KIT_QUERY_KEY = ['brand-kit'] as const;

export type { BrandKitResponse, StoredState };

/** The six UI states of FR-015 (data-model "Estado del brand kit en la web"). */
export type BrandKitUiState =
  | { readonly status: 'loading' }
  | { readonly status: 'read_error' }
  | { readonly status: 'missing' }
  | { readonly status: 'invalid'; readonly issues: readonly Issue[] }
  | { readonly status: 'incomplete' | 'complete'; readonly stored: StoredState };

/** Result of a write: saved state, or the validation issues of a 400. */
export type WriteResult =
  | { readonly ok: true; readonly state: StoredState }
  | { readonly ok: false; readonly issues: readonly Issue[] };

async function fetchBrandKit(): Promise<BrandKitResponse> {
  const response = await request('/api/brand-kit');
  if (response.status !== 200)
    throw new ApiError('No se pudo cargar el brand kit', response.status);
  return parseBody(brandKitResponseSchema, response);
}

/** Saved brand kit. No automatic retries: the user retries (research R7). */
export function useBrandKit(): UseQueryResult<BrandKitResponse> {
  return useQuery({ queryKey: BRAND_KIT_QUERY_KEY, queryFn: fetchBrandKit, retry: false });
}

/**
 * Reads the saved kit again and writes it to the cache (opening the form or "Ver contexto",
 * research R7): one request, shared with the notice.
 */
export function useRefreshBrandKit(): () => Promise<BrandKitResponse> {
  const client = useQueryClient();
  return () =>
    client
      .fetchQuery({ queryKey: BRAND_KIT_QUERY_KEY, queryFn: fetchBrandKit, staleTime: 0 })
      .catch((error: unknown) => {
        if (!isCancelledError(error)) throw error;
        // A save or import cancels in-flight reads, then writes its state to the cache: wait for it.
        return nextCachedState(client, error);
      });
}

const CACHE_WAIT_MS = 5000;

function nextCachedState(client: QueryClient, cancelled: unknown): Promise<BrandKitResponse> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      unsubscribe();
      reject(cancelled);
    }, CACHE_WAIT_MS);
    const unsubscribe = client.getQueryCache().subscribe((event) => {
      if (event.query.queryHash !== JSON.stringify(BRAND_KIT_QUERY_KEY)) return;
      if (event.type !== 'updated' || event.action.type !== 'success') return;
      clearTimeout(timer);
      unsubscribe();
      resolve(event.query.state.data as BrandKitResponse);
    });
  });
}

export function brandKitUiState(query: UseQueryResult<BrandKitResponse>): BrandKitUiState {
  if (query.isPending) return { status: 'loading' };
  if (query.isError) return { status: 'read_error' };
  return uiStateOf(query.data);
}

/** UI state of a successful read. */
export function uiStateOf(data: BrandKitResponse): BrandKitUiState {
  if (data.state === 'missing') return { status: 'missing' };
  if (data.state === 'invalid') return { status: 'invalid', issues: data.issues };
  return { status: data.completeness.complete ? 'complete' : 'incomplete', stored: data };
}

async function readWrite(
  response: Awaited<ReturnType<typeof request>>,
  toState: (body: Awaited<ReturnType<typeof request>>) => StoredState,
): Promise<WriteResult> {
  if (response.status === 200) return { ok: true, state: toState(response) };
  if (response.status === 400) {
    const invalid = invalidResponseSchema.safeParse(response.body);
    if (invalid.success) return { ok: false, issues: invalid.data.issues };
  }
  throw new ApiError('No se pudo guardar', response.status);
}

/**
 * Writes the saved state to the cache after cancelling in-flight reads, so a GET started before
 * the write cannot overwrite it and the notice updates without reloading (FR-015, SC-006).
 */
function useWriteToCache() {
  const client = useQueryClient();
  return async (result: WriteResult) => {
    if (!result.ok) return;
    await client.cancelQueries({ queryKey: BRAND_KIT_QUERY_KEY });
    client.setQueryData(BRAND_KIT_QUERY_KEY, result.state);
  };
}

export function useSaveBrandKit() {
  const writeToCache = useWriteToCache();
  return useMutation({
    mutationFn: async (kit: BrandKit) =>
      readWrite(
        await request('/api/brand-kit', {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(kit),
        }),
        (response) => parseBody(storedStateSchema, response),
      ),
    onSuccess: writeToCache,
  });
}

export function useImport() {
  const writeToCache = useWriteToCache();
  return useMutation({
    mutationFn: async (text: string) =>
      readWrite(
        await request('/api/import', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: text,
        }),
        (response) => parseBody(importResponseSchema, response).state,
      ),
    onSuccess: writeToCache,
  });
}

/** UI status from the cache, for the e2e test hook (it lives outside React). */
export function brandKitStatusFromCache(client: QueryClient): BrandKitUiState['status'] {
  const query = client.getQueryState<BrandKitResponse>(BRAND_KIT_QUERY_KEY);
  if (!query || (query.data === undefined && query.status === 'pending')) return 'loading';
  if (query.status === 'error') return 'read_error';
  const data = query.data;
  if (!data) return 'loading';
  if (data.state === 'missing') return 'missing';
  if (data.state === 'invalid') return 'invalid';
  return data.completeness.complete ? 'complete' : 'incomplete';
}
