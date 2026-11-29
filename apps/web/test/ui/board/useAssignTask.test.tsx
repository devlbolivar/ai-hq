import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { AppProviders, createQueryClient } from '../../../src/AppProviders';
import { TASKS_QUERY_KEY, useContentTasks, type TaskEnvelope } from '../../../src/api/contentTasks';
import { createOfficeStore } from '../../../src/state/store';
import { useAssignTask } from '../../../src/ui/board/useAssignTask';
import { makeTask } from '../../fixtures/contentTasks';
import { fakeTaskServer } from '../../msw/contentTasks';

afterEach(cleanup);

async function setup() {
  const client = createQueryClient();
  const store = createOfficeStore({ viewport: { width: 1280, height: 800 }, paused: true });
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <AppProviders queryClient={client}>{children}</AppProviders>
  );
  const { result } = renderHook(
    () => {
      useContentTasks();
      return useAssignTask(store);
    },
    { wrapper: Wrapper },
  );
  await waitFor(() => expect(client.getQueryData(TASKS_QUERY_KEY)).toBeDefined());
  const task = (id: string) =>
    client.getQueryData<TaskEnvelope[]>(TASKS_QUERY_KEY)?.find((e) => e.task.id === id)?.task;
  return { assign: result.current, store, task };
}

describe('useAssignTask (US2-1, US2-5–US2-7, FR-017)', () => {
  it('assigns the task to the agent: drafting, assigned, no notice', async () => {
    fakeTaskServer([makeTask('brief', { id: 't' })]);
    const { assign, store, task } = await setup();
    await act(() => assign('t', 'copywriter'));
    expect(task('t')).toMatchObject({ status: 'drafting', assigneeId: 'copywriter' });
    expect(store.getState().taskNotice).toBeNull();
  });

  it('an "Idea" task is rejected with the reason and does not change', async () => {
    fakeTaskServer([makeTask('idea', { id: 't' })]);
    const { assign, store, task } = await setup();
    await act(() => assign('t', 'copywriter'));
    expect(store.getState().taskNotice?.message).toBe(
      'Completa el brief y el pilar antes de asignar',
    );
    expect(task('t')?.status).toBe('idea');
  });

  it('a busy agent is rejected naming the task it drafts', async () => {
    fakeTaskServer([
      makeTask('drafting', { id: 'busy', title: 'Guion de otoño', agentId: 'copywriter' }),
      makeTask('brief', { id: 't' }),
    ]);
    const { assign, store } = await setup();
    await act(() => assign('t', 'copywriter'));
    expect(store.getState().taskNotice?.message).toBe(
      'Copywriter está ocupado con «Guion de otoño»',
    );
  });

  it('a generation block shows its reason and what is missing', async () => {
    const fake = fakeTaskServer([makeTask('brief', { id: 't' })]);
    fake.setGate({ allowed: false, reason: 'network_unavailable', missing: ['Instagram: handle'] });
    const { assign, store, task } = await setup();
    await act(() => assign('t', 'copywriter'));
    expect(store.getState().taskNotice?.message).toBe('Red no disponible: Instagram: handle');
    expect(task('t')?.status).toBe('brief');
  });

  it('a failed save offers "Reintentar", which assigns again', async () => {
    const fake = fakeTaskServer([makeTask('brief', { id: 't' })]);
    const { assign, store, task } = await setup();
    fake.failNextWrite();
    await act(() => assign('t', 'copywriter'));
    const notice = store.getState().taskNotice!;
    expect(notice.message).toBe('No se pudo guardar');
    await act(async () => notice.retry!());
    await waitFor(() => expect(task('t')?.status).toBe('drafting'));
  });

  it('an unknown task (deleted elsewhere) changes nothing', async () => {
    const fake = fakeTaskServer([]);
    const { assign } = await setup();
    await act(() => assign('gone', 'copywriter'));
    expect(fake.requests).toEqual([]);
  });
});

describe('failureMessage of a generation block (US2-7)', () => {
  it.each([
    ['brand_incomplete', 'Brand kit incompleto'],
    ['network_unavailable', 'Red no disponible'],
    ['brand_kit_missing', 'No hay brand kit'],
    ['brand_kit_invalid', 'El brand kit guardado no es válido'],
  ])('%s → "%s: …"', async (reason, label) => {
    const { failureMessage } = await import('../../../src/ui/board/useAssignTask');
    expect(
      failureMessage({ ok: false, kind: 'blocked', reason, missing: ['Nicho'], message: 'x' }),
    ).toBe(`${label}: Nicho`);
  });
});
