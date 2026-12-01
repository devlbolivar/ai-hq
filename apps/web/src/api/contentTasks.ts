import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type UseQueryResult,
} from '@tanstack/react-query';
import type { RejectionCode, TaskInput } from '@ai-hq/domain';
import {
  generationBlockedSchema,
  invalidRequestSchema,
  invalidTaskSchema,
  staleRevisionSchema,
  taskEnvelopeSchema,
  taskLimitSchema,
  taskListResponseSchema,
  transitionRejectedSchema,
  type Issue,
  type TaskEnvelope,
} from '@ai-hq/shared';
import { ApiError, parseBody, request, type ApiResponse } from './client';

export const TASKS_QUERY_KEY = ['content-tasks'] as const;

export type { TaskEnvelope };

/** Body of each command without `expectedRevision` (contracts/http-api.md "Esquemas"). */
export interface CommandBodies {
  assign: { readonly agentId: string };
  produce: Record<string, never>;
  retry: Record<string, never>;
  approve: { readonly confirmViolations: boolean };
  'request-changes': { readonly feedback: string };
  handoff: { readonly toAgentId: string; readonly note: string };
  reject: { readonly reason: string };
  schedule: { readonly date: string; readonly time: string | null };
  unschedule: Record<string, never>;
  publish: { readonly url: string | null };
}
export type CommandName = keyof CommandBodies;

export const STALE_MESSAGE = 'La tarea cambió en otra pestaña';
export const SAVE_FAILED_MESSAGE = 'No se pudo guardar';
export const NOT_FOUND_MESSAGE = 'La tarea ya no existe';

/** Outcome of a task write: the saved task (`null` after a delete) or why it was not saved. */
export type TaskMutationResult =
  | { readonly ok: true; readonly task: TaskEnvelope | null }
  | {
      readonly ok: false;
      readonly kind: 'rejected';
      readonly code: RejectionCode;
      readonly message: string;
    }
  | {
      readonly ok: false;
      readonly kind: 'blocked';
      readonly reason: string;
      readonly missing: readonly string[];
      readonly message: string;
    }
  | {
      readonly ok: false;
      readonly kind: 'stale';
      readonly current: TaskEnvelope;
      readonly message: string;
    }
  | { readonly ok: false; readonly kind: 'invalid'; readonly issues: readonly Issue[] }
  | { readonly ok: false; readonly kind: 'limit'; readonly message: string }
  | { readonly ok: false; readonly kind: 'not_found'; readonly message: string }
  | { readonly ok: false; readonly kind: 'save_failed'; readonly message: string };

export type TaskFailure = Extract<TaskMutationResult, { ok: false }>;

async function fetchTasks(): Promise<TaskEnvelope[]> {
  const response = await request('/api/tasks');
  if (response.status !== 200)
    throw new ApiError('No se pudieron leer las tareas', response.status);
  return parseBody(taskListResponseSchema, response).tasks;
}

/** All tasks, in `created_at` order (no automatic retries: the client defaults). */
export function useContentTasks(): UseQueryResult<TaskEnvelope[]> {
  return useQuery({ queryKey: TASKS_QUERY_KEY, queryFn: fetchTasks });
}

/** Typed failure of a non-2xx answer; anything outside the contract is a save failure. */
function failureOf(response: ApiResponse): TaskFailure {
  const { body } = response;
  const rejected = transitionRejectedSchema.safeParse(body);
  if (rejected.success) {
    const { code, message } = rejected.data;
    return { ok: false, kind: 'rejected', code, message };
  }
  const blocked = generationBlockedSchema.safeParse(body);
  if (blocked.success) {
    const { reason, missing, message } = blocked.data;
    return { ok: false, kind: 'blocked', reason, missing, message };
  }
  const stale = staleRevisionSchema.safeParse(body);
  if (stale.success) {
    return { ok: false, kind: 'stale', current: stale.data.current, message: STALE_MESSAGE };
  }
  const invalid = invalidTaskSchema.safeParse(body);
  if (invalid.success) return { ok: false, kind: 'invalid', issues: invalid.data.issues };
  const badRequest = invalidRequestSchema.safeParse(body);
  if (badRequest.success) return { ok: false, kind: 'invalid', issues: badRequest.data.issues };
  const limit = taskLimitSchema.safeParse(body);
  if (limit.success) return { ok: false, kind: 'limit', message: limit.data.message };
  return { ok: false, kind: 'save_failed', message: SAVE_FAILED_MESSAGE };
}

/** Sends a write; a network error is a typed save failure (spec, "Fallo al guardar"). */
async function write(path: string, init: RequestInit, ok: number): Promise<TaskMutationResult> {
  let response: ApiResponse;
  try {
    response = await request(path, {
      ...init,
      headers: { 'content-type': 'application/json' },
    });
  } catch {
    return { ok: false, kind: 'save_failed', message: SAVE_FAILED_MESSAGE };
  }
  if (response.status === ok) {
    return { ok: true, task: ok === 204 ? null : parseBody(taskEnvelopeSchema, response) };
  }
  // Deleted or replaced elsewhere (another tab, an import): not a transient failure.
  if (response.status === 404) return { ok: false, kind: 'not_found', message: NOT_FOUND_MESSAGE };
  return failureOf(response);
}

type Change = { readonly upsert: TaskEnvelope } | { readonly remove: string };

/**
 * Cancels in-flight reads, then writes the change, so an older GET cannot overwrite it. An upsert
 * older than the cached revision (a delayed response, an old `stale.current`) is dropped (T079-07).
 */
async function applyToCache(client: QueryClient, change: Change): Promise<void> {
  await client.cancelQueries({ queryKey: TASKS_QUERY_KEY });
  client.setQueryData<TaskEnvelope[]>(TASKS_QUERY_KEY, (tasks = []) => {
    if ('remove' in change) return tasks.filter((e) => e.task.id !== change.remove);
    const { upsert } = change;
    const cachedTask = tasks.find((e) => e.task.id === upsert.task.id);
    if (!cachedTask) return [...tasks, upsert];
    if (upsert.revision < cachedTask.revision) return tasks;
    return tasks.map((e) => (e === cachedTask ? upsert : e));
  });
}

function useCacheWriter(removedId?: (vars: never) => string) {
  const client = useQueryClient();
  return async (result: TaskMutationResult, vars: unknown) => {
    if (result.ok) {
      if (result.task) await applyToCache(client, { upsert: result.task });
      else if (removedId) await applyToCache(client, { remove: removedId(vars as never) });
    } else if (result.kind === 'stale') {
      await applyToCache(client, { upsert: result.current });
    } else if (result.kind === 'not_found') {
      const taskId = (vars as { taskId?: unknown } | undefined)?.taskId;
      if (typeof taskId === 'string') await applyToCache(client, { remove: taskId });
    }
  };
}

const json = (body: unknown) => ({ body: JSON.stringify(body) });

export function useCreateTask() {
  const onSuccess = useCacheWriter();
  return useMutation({
    mutationFn: (input: TaskInput) => write('/api/tasks', { method: 'POST', ...json(input) }, 201),
    onSuccess,
  });
}

export interface PatchVariables {
  readonly taskId: string;
  readonly revision: number;
  readonly patch: Partial<TaskInput>;
}

export function usePatchTask() {
  const onSuccess = useCacheWriter();
  return useMutation({
    mutationFn: ({ taskId, revision, patch }: PatchVariables) =>
      write(
        `/api/tasks/${encodeURIComponent(taskId)}`,
        { method: 'PATCH', ...json({ ...patch, expectedRevision: revision }) },
        200,
      ),
    onSuccess,
  });
}

export interface DeleteVariables {
  readonly taskId: string;
  readonly revision: number;
}

export function useDeleteTask() {
  const onSuccess = useCacheWriter((vars: DeleteVariables) => vars.taskId);
  return useMutation({
    mutationFn: ({ taskId, revision }: DeleteVariables) =>
      write(
        `/api/tasks/${encodeURIComponent(taskId)}?expectedRevision=${revision}`,
        { method: 'DELETE' },
        204,
      ),
    onSuccess,
  });
}

export interface CommandVariables<C extends CommandName> {
  readonly taskId: string;
  readonly revision: number;
  readonly body: CommandBodies[C];
}

/** One command endpoint (`POST /api/tasks/:id/<command>`), e.g. `useTaskCommand('approve')`. */
export function useTaskCommand<C extends CommandName>(command: C) {
  const onSuccess = useCacheWriter();
  return useMutation({
    mutationFn: ({ taskId, revision, body }: CommandVariables<C>) =>
      write(
        `/api/tasks/${encodeURIComponent(taskId)}/${command}`,
        { method: 'POST', ...json({ ...body, expectedRevision: revision }) },
        200,
      ),
    onSuccess,
  });
}
