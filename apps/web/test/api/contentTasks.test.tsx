import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { http, HttpResponse } from 'msw';
import type { TaskEnvelope } from '@ai-hq/shared';
import { AppProviders, createQueryClient } from '../../src/AppProviders';
import {
  TASKS_QUERY_KEY,
  useContentTasks,
  useCreateTask,
  useDeleteTask,
  usePatchTask,
  useTaskCommand,
  type TaskMutationResult,
} from '../../src/api/contentTasks';
import { makeTask } from '../fixtures/contentTasks';
import { fakeTaskServer } from '../msw/contentTasks';
import { server } from '../msw/server';

afterEach(cleanup);

function wrapper() {
  const client = createQueryClient();
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <AppProviders queryClient={client}>{children}</AppProviders>
  );
  return { client, Wrapper };
}

const cached = (client: ReturnType<typeof createQueryClient>) =>
  client.getQueryData<TaskEnvelope[]>(TASKS_QUERY_KEY);

const NEW_TASK = {
  title: 'Ideas de verano',
  brief: '',
  platform: 'instagram',
  format: 'reel',
  pillar: '',
  priority: 'med',
  dueDate: null,
  tags: [],
};

async function loaded(
  client: ReturnType<typeof createQueryClient>,
  Wrapper: (props: { children: ReactNode }) => ReactNode,
) {
  const { result } = renderHook(useContentTasks, { wrapper: Wrapper });
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  return { result, client };
}

describe('useContentTasks (contracts/http-api.md GET /api/tasks)', () => {
  it('reads the task envelopes', async () => {
    fakeTaskServer([makeTask('brief', { id: 't1' })]);
    const { client, Wrapper } = wrapper();
    const { result } = await loaded(client, Wrapper);
    expect(result.current.data?.map((e) => [e.task.id, e.revision])).toEqual([['t1', 1]]);
  });

  it('is empty by default (first run)', async () => {
    const { client, Wrapper } = wrapper();
    const { result } = await loaded(client, Wrapper);
    expect(result.current.data).toEqual([]);
  });

  it('fails on a response that breaks the contract, without retrying', async () => {
    let calls = 0;
    server.use(
      http.get('/api/tasks', () => {
        calls += 1;
        return HttpResponse.json({ tasks: [{ task: { id: 1 }, revision: 1 }] });
      }),
    );
    const { Wrapper } = wrapper();
    const { result } = renderHook(useContentTasks, { wrapper: Wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(calls).toBe(1);
  });
});

describe('task mutations (TanStack Query: cancelQueries + setQueryData)', () => {
  it('create posts the raw input and appends the created task to the cache', async () => {
    const fake = fakeTaskServer();
    const { client, Wrapper } = wrapper();
    await loaded(client, Wrapper);
    const { result } = renderHook(useCreateTask, { wrapper: Wrapper });
    let outcome: TaskMutationResult | undefined;
    await act(async () => {
      outcome = await result.current.mutateAsync(NEW_TASK);
    });
    expect(fake.requests.at(-1)).toMatchObject({ method: 'POST', body: NEW_TASK });
    expect(outcome).toMatchObject({ ok: true, task: { task: { status: 'idea' }, revision: 1 } });
    expect(cached(client)?.map((e) => e.task.title)).toEqual(['Ideas de verano']);
  });

  it('create returns the field issues of a 400 and leaves the cache', async () => {
    fakeTaskServer();
    const { client, Wrapper } = wrapper();
    await loaded(client, Wrapper);
    const { result } = renderHook(useCreateTask, { wrapper: Wrapper });
    let outcome: TaskMutationResult | undefined;
    await act(async () => {
      outcome = await result.current.mutateAsync({ ...NEW_TASK, title: '  ' });
    });
    expect(outcome).toMatchObject({ ok: false, kind: 'invalid' });
    expect(outcome?.ok === false && outcome.kind === 'invalid' && outcome.issues[0]?.path).toEqual([
      'title',
    ]);
    expect(cached(client)).toEqual([]);
  });

  it('a command sends expectedRevision and replaces the task in the cache', async () => {
    const fake = fakeTaskServer([makeTask('brief', { id: 't1' })]);
    const { client, Wrapper } = wrapper();
    await loaded(client, Wrapper);
    const { result } = renderHook(() => useTaskCommand('assign'), { wrapper: Wrapper });
    let outcome: TaskMutationResult | undefined;
    await act(async () => {
      outcome = await result.current.mutateAsync({
        taskId: 't1',
        revision: 1,
        body: { agentId: 'scriptwriter' },
      });
    });
    expect(fake.requests.at(-1)).toEqual({
      method: 'POST',
      path: '/api/tasks/t1/assign',
      body: { agentId: 'scriptwriter', expectedRevision: 1 },
    });
    expect(outcome).toMatchObject({ ok: true });
    expect(cached(client)?.[0]).toMatchObject({
      revision: 2,
      task: { status: 'drafting', assigneeId: 'scriptwriter' },
    });
  });

  it('a 409 transition_rejected comes back as a typed rejection', async () => {
    fakeTaskServer([makeTask('idea', { id: 't1' })]);
    const { client, Wrapper } = wrapper();
    await loaded(client, Wrapper);
    const { result } = renderHook(() => useTaskCommand('assign'), { wrapper: Wrapper });
    let outcome: TaskMutationResult | undefined;
    await act(async () => {
      outcome = await result.current.mutateAsync({
        taskId: 't1',
        revision: 1,
        body: { agentId: 'scriptwriter' },
      });
    });
    expect(outcome).toEqual({
      ok: false,
      kind: 'rejected',
      code: 'brief_incomplete',
      message: 'Completa el brief y el pilar antes de asignar',
    });
    expect(cached(client)?.[0]?.task.status).toBe('idea');
  });

  it('a 409 generation_blocked comes back with its reason and what is missing', async () => {
    const fake = fakeTaskServer([makeTask('brief', { id: 't1' })]);
    fake.setGate({ allowed: false, reason: 'network_unavailable', missing: ['Instagram: handle'] });
    const { client, Wrapper } = wrapper();
    await loaded(client, Wrapper);
    const { result } = renderHook(() => useTaskCommand('assign'), { wrapper: Wrapper });
    let outcome: TaskMutationResult | undefined;
    await act(async () => {
      outcome = await result.current.mutateAsync({
        taskId: 't1',
        revision: 1,
        body: { agentId: 'scriptwriter' },
      });
    });
    expect(outcome).toMatchObject({
      ok: false,
      kind: 'blocked',
      reason: 'network_unavailable',
      missing: ['Instagram: handle'],
    });
  });

  it('a 409 stale_revision writes the current task to the cache and says why', async () => {
    const fake = fakeTaskServer([makeTask('review', { id: 't1' })]);
    const { client, Wrapper } = wrapper();
    await loaded(client, Wrapper);
    fake.touch('t1', (task) => ({ ...task, title: 'Cambiada en otra pestaña' }));
    const { result } = renderHook(() => useTaskCommand('approve'), { wrapper: Wrapper });
    let outcome: TaskMutationResult | undefined;
    await act(async () => {
      outcome = await result.current.mutateAsync({
        taskId: 't1',
        revision: 1,
        body: { confirmViolations: false },
      });
    });
    expect(outcome).toMatchObject({
      ok: false,
      kind: 'stale',
      message: 'La tarea cambió en otra pestaña',
    });
    expect(cached(client)?.[0]).toMatchObject({
      revision: 2,
      task: { title: 'Cambiada en otra pestaña', status: 'review' },
    });
  });

  it('a network failure or a 5xx is a typed save_failed, never retried automatically', async () => {
    const fake = fakeTaskServer([makeTask('review', { id: 't1' })]);
    const { client, Wrapper } = wrapper();
    await loaded(client, Wrapper);
    fake.failNextWrite();
    const { result } = renderHook(() => useTaskCommand('approve'), { wrapper: Wrapper });
    let outcome: TaskMutationResult | undefined;
    await act(async () => {
      outcome = await result.current.mutateAsync({
        taskId: 't1',
        revision: 1,
        body: { confirmViolations: false },
      });
    });
    expect(outcome).toEqual({ ok: false, kind: 'save_failed', message: 'No se pudo guardar' });
    expect(fake.requests.filter((r) => r.path.endsWith('/approve'))).toHaveLength(1);
    expect(cached(client)?.[0]?.task.status).toBe('review');

    server.use(http.post('/api/tasks/:id/approve', () => HttpResponse.error()));
    await act(async () => {
      outcome = await result.current.mutateAsync({
        taskId: 't1',
        revision: 1,
        body: { confirmViolations: false },
      });
    });
    expect(outcome).toMatchObject({ ok: false, kind: 'save_failed' });
  });

  it('a 200 that breaks the contract throws', async () => {
    fakeTaskServer([makeTask('review', { id: 't1' })]);
    server.use(http.post('/api/tasks/:id/approve', () => HttpResponse.json({ nope: true })));
    const { client, Wrapper } = wrapper();
    await loaded(client, Wrapper);
    const { result } = renderHook(() => useTaskCommand('approve'), { wrapper: Wrapper });
    await act(async () => {
      await expect(
        result.current.mutateAsync({
          taskId: 't1',
          revision: 1,
          body: { confirmViolations: false },
        }),
      ).rejects.toThrow('Respuesta del servidor fuera de contrato');
    });
  });

  it('patch sends the editable fields with expectedRevision', async () => {
    const fake = fakeTaskServer([makeTask('idea', { id: 't1' })]);
    const { client, Wrapper } = wrapper();
    await loaded(client, Wrapper);
    const { result } = renderHook(usePatchTask, { wrapper: Wrapper });
    await act(async () => {
      await result.current.mutateAsync({
        taskId: 't1',
        revision: 1,
        patch: { brief: 'Un brief', pillar: 'Producto' },
      });
    });
    expect(fake.requests.at(-1)).toMatchObject({
      method: 'PATCH',
      body: { brief: 'Un brief', pillar: 'Producto', expectedRevision: 1 },
    });
    expect(cached(client)?.[0]?.task.status).toBe('brief');
  });

  it('delete sends expectedRevision in the query and removes the task from the cache', async () => {
    const fake = fakeTaskServer([makeTask('brief', { id: 't1' }), makeTask('idea', { id: 't2' })]);
    const { client, Wrapper } = wrapper();
    await loaded(client, Wrapper);
    const { result } = renderHook(useDeleteTask, { wrapper: Wrapper });
    let outcome: TaskMutationResult | undefined;
    await act(async () => {
      outcome = await result.current.mutateAsync({ taskId: 't1', revision: 1 });
    });
    expect(outcome).toEqual({ ok: true, task: null });
    expect(fake.rows.has('t1')).toBe(false);
    expect(cached(client)?.map((e) => e.task.id)).toEqual(['t2']);
  });
});

describe('a task deleted elsewhere (T079-11)', () => {
  it('a 404 is a typed not_found and the task leaves the cache', async () => {
    const fake = fakeTaskServer([makeTask('drafting', { id: 't1' })]);
    const { client, Wrapper } = wrapper();
    await loaded(client, Wrapper);
    fake.rows.delete('t1');
    const { result } = renderHook(() => useTaskCommand('produce'), { wrapper: Wrapper });
    let outcome: TaskMutationResult | undefined;
    await act(async () => {
      outcome = await result.current.mutateAsync({ taskId: 't1', revision: 1, body: {} });
    });
    expect(outcome).toEqual({ ok: false, kind: 'not_found', message: 'La tarea ya no existe' });
    expect(cached(client)).toEqual([]);
  });
});

describe('the task cache never goes back a revision (T079-07)', () => {
  const ahead = (client: ReturnType<typeof createQueryClient>) =>
    client.setQueryData<TaskEnvelope[]>(TASKS_QUERY_KEY, (tasks = []) =>
      tasks.map((e) => ({ ...e, revision: 3, task: { ...e.task, title: 'Revisión 3' } })),
    );

  it('drops a delayed write response older than the cached revision', async () => {
    fakeTaskServer([makeTask('brief', { id: 't1' })]);
    const { client, Wrapper } = wrapper();
    await loaded(client, Wrapper);
    const old = { ...cached(client)![0]!, revision: 2 };
    server.use(http.post('/api/tasks/t1/assign', () => HttpResponse.json(old)));
    ahead(client);
    const { result } = renderHook(() => useTaskCommand('assign'), { wrapper: Wrapper });
    await act(async () => {
      await result.current.mutateAsync({
        taskId: 't1',
        revision: 1,
        body: { agentId: 'scriptwriter' },
      });
    });
    expect(cached(client)?.[0]).toMatchObject({ revision: 3, task: { title: 'Revisión 3' } });
  });

  it('drops a stale_revision current older than the cached revision', async () => {
    fakeTaskServer([makeTask('review', { id: 't1' })]);
    const { client, Wrapper } = wrapper();
    await loaded(client, Wrapper);
    const current = { ...cached(client)![0]!, revision: 2 };
    server.use(
      http.post('/api/tasks/t1/approve', () =>
        HttpResponse.json(
          { error: 'stale_revision', current },
          { status: 409 },
        ),
      ),
    );
    ahead(client);
    const { result } = renderHook(() => useTaskCommand('approve'), { wrapper: Wrapper });
    let outcome: TaskMutationResult | undefined;
    await act(async () => {
      outcome = await result.current.mutateAsync({
        taskId: 't1',
        revision: 1,
        body: { confirmViolations: false },
      });
    });
    expect(outcome).toMatchObject({ ok: false, kind: 'stale' });
    expect(cached(client)?.[0]).toMatchObject({ revision: 3, task: { title: 'Revisión 3' } });
  });

  it('still applies a response with the same or a newer revision', async () => {
    fakeTaskServer([makeTask('brief', { id: 't1' })]);
    const { client, Wrapper } = wrapper();
    await loaded(client, Wrapper);
    const newer = { ...cached(client)![0]!, revision: 4 };
    server.use(http.patch('/api/tasks/t1', () => HttpResponse.json(newer)));
    ahead(client);
    const { result } = renderHook(usePatchTask, { wrapper: Wrapper });
    await act(async () => {
      await result.current.mutateAsync({ taskId: 't1', revision: 3, patch: { title: 'x' } });
    });
    expect(cached(client)?.[0]?.revision).toBe(4);
  });
});
