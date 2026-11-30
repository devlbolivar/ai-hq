import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ContentTask } from '@ai-hq/domain';
import { createOfficeStore } from '../../../src/state/store';
import { TaskDetail } from '../../../src/ui/board/TaskDetail';
import { makeTask } from '../../fixtures/contentTasks';
import { fakeTaskServer } from '../../msw/contentTasks';
import { renderWithClient } from '../../renderWithClient';

afterEach(cleanup);

async function openAssign(tasks: ContentTask[], id = 't') {
  const fake = fakeTaskServer(tasks);
  const store = createOfficeStore({ viewport: { width: 1280, height: 800 }, paused: true });
  store.getState().openTaskDetail(id);
  renderWithClient(<TaskDetail store={store} />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Asignar a…' }));
  const dialog = screen.getByRole('dialog', { name: 'Asignar a…' });
  return { fake, store, user, dialog };
}

describe('AssignDialog (FR-011, FR-012, FR-032)', () => {
  it('offers the 6 agents, busy ones disabled with the task they draft', async () => {
    const { dialog } = await openAssign([
      makeTask('brief', { id: 't' }),
      makeTask('drafting', { id: 'd', title: 'Guion de otoño', agentId: 'copywriter' }),
    ]);
    const group = within(dialog).getByRole('radiogroup', { name: 'Agente' });
    const radios = within(group).getAllByRole('radio');
    expect(radios).toHaveLength(6);
    const copywriter = within(group).getByRole('radio', { name: /Copywriter/ });
    expect(copywriter).toHaveProperty('disabled', true);
    expect(within(group).getByText('Ocupado con «Guion de otoño»')).toBeTruthy();
    expect(within(group).getByRole('radio', { name: /Scriptwriter/ })).toHaveProperty(
      'disabled',
      false,
    );
  });

  it('assigns the chosen agent: the task goes to "Redactando"', async () => {
    const { fake, user, dialog } = await openAssign([makeTask('brief', { id: 't' })]);
    const assign = within(dialog).getByRole('button', { name: 'Asignar' });
    expect(assign).toHaveProperty('disabled', true);
    await user.click(within(dialog).getByRole('radio', { name: /Trend Scout/ }));
    await user.click(assign);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Asignar a…' })).toBeNull());
    expect(fake.tasks()[0]).toMatchObject({ status: 'drafting', assigneeId: 'trend-scout' });
  });

  it('shows a rejection inside the dialog and keeps it open', async () => {
    const { fake, user, dialog } = await openAssign([makeTask('brief', { id: 't' })]);
    fake.setGate({ allowed: false, reason: 'brand_incomplete', missing: ['Nicho'] });
    await user.click(within(dialog).getByRole('radio', { name: /Scriptwriter/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Asignar' }));
    expect((await within(dialog).findByRole('alert')).textContent).toMatch(/Nicho$/);
    expect(fake.tasks()[0]?.status).toBe('brief');
  });

  it('is only offered in "Brief"', async () => {
    fakeTaskServer([makeTask('idea', { id: 't' })]);
    const store = createOfficeStore({ viewport: { width: 1280, height: 800 }, paused: true });
    store.getState().openTaskDetail('t');
    renderWithClient(<TaskDetail store={store} />);
    await screen.findByRole('dialog');
    expect(screen.queryByRole('button', { name: 'Asignar a…' })).toBeNull();
  });
});
