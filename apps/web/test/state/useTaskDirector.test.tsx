import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { AppProviders, createQueryClient } from '../../src/AppProviders';
import { TASKS_QUERY_KEY, useContentTasks, type TaskEnvelope } from '../../src/api/contentTasks';
import { createOfficeStore } from '../../src/state/store';
import { DRAFT_WORK_MS } from '../../src/state/taskDirector';
import { useTaskDirector } from '../../src/state/useTaskDirector';
import { makeTask } from '../fixtures/contentTasks';
import { fakeTaskServer } from '../msw/contentTasks';

afterEach(cleanup);

async function setup(paused = false) {
  const client = createQueryClient();
  const store = createOfficeStore({ viewport: { width: 1280, height: 800 }, seed: 4, paused });
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <AppProviders queryClient={client}>{children}</AppProviders>
  );
  renderHook(
    () => {
      useContentTasks();
      useTaskDirector(store);
    },
    { wrapper: Wrapper },
  );
  await waitFor(() => expect(client.getQueryData(TASKS_QUERY_KEY)).toBeDefined());
  const tick = (ms: number) =>
    act(() => {
      for (let t = 0; t < ms; t += 16) store.getState().tick(16);
    });
  const task = () => client.getQueryData<TaskEnvelope[]>(TASKS_QUERY_KEY)![0]!.task;
  const agent = () => store.getState().sim.agents.find((a) => a.id === 'scriptwriter')!;
  return { client, store, tick, task, agent };
}

describe('useTaskDirector (FR-013, FR-014, FR-016)', () => {
  it('sends the assignee to its desk, works, requests one draft and presents it', async () => {
    const fake = fakeTaskServer([makeTask('drafting', { id: 't' })]);
    const { store, tick, task, agent } = await setup();
    tick(16);
    expect(agent().forced).toBe(true);
    expect(agent().target?.activity).toBe('work');
    expect(store.getState().taskPhases.t?.kind).toBe('to_desk');

    // Walk to the desk, then work DRAFT_WORK_MS of simulated time.
    for (let i = 0; i < 40 && store.getState().taskPhases.t?.kind !== 'working'; i++) tick(500);
    expect(agent().status).toBe('working');
    tick(DRAFT_WORK_MS + 200);
    await waitFor(() => expect(task().status).toBe('review'));
    expect(fake.requests.filter((r) => r.path.endsWith('/produce'))).toHaveLength(1);
    expect(task().outputs).toHaveLength(1);

    tick(32);
    expect(store.getState().taskPhases.t?.kind).toBe('presenting');
    expect(agent().target?.activity).toBe('review');
  });

  it('makes no progress while the simulation is paused', async () => {
    const fake = fakeTaskServer([makeTask('drafting', { id: 't' })]);
    const { store, tick } = await setup(true);
    tick(DRAFT_WORK_MS * 3);
    expect(store.getState().taskPhases.t?.kind ?? 'to_desk').toBe('to_desk');
    expect(fake.requests).toEqual([]);
  });

  it('a failed produce is retried later, not on every frame', async () => {
    const fake = fakeTaskServer([makeTask('drafting', { id: 't' })]);
    const { store, tick, task } = await setup();
    for (let i = 0; i < 40 && store.getState().taskPhases.t?.kind !== 'working'; i++) tick(500);
    fake.failNextWrite();
    tick(DRAFT_WORK_MS + 200);
    await waitFor(() =>
      expect(fake.requests.filter((r) => r.path.endsWith('/produce'))).toHaveLength(1),
    );
    tick(200);
    expect(fake.requests.filter((r) => r.path.endsWith('/produce'))).toHaveLength(1);
    tick(3000);
    await waitFor(() => expect(task().status).toBe('review'));
  });
});

describe('useTaskDirector keeps the task query alive (board closed, US2-8)', () => {
  it('loads the tasks itself and sends the assignee to its desk', async () => {
    fakeTaskServer([makeTask('drafting', { id: 't' })]);
    const client = createQueryClient();
    const store = createOfficeStore({ viewport: { width: 1280, height: 800 }, seed: 4 });
    const Wrapper = ({ children }: { children: ReactNode }) => (
      <AppProviders queryClient={client}>{children}</AppProviders>
    );
    renderHook(() => useTaskDirector(store), { wrapper: Wrapper });
    await waitFor(() => expect(client.getQueryData(TASKS_QUERY_KEY)).toBeDefined());
    act(() => store.getState().tick(16));
    expect(store.getState().sim.agents.find((a) => a.id === 'scriptwriter')!.forced).toBe(true);
  });
});
