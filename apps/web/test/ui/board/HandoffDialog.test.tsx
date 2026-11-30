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

async function openHandoff(tasks: ContentTask[]) {
  const fake = fakeTaskServer(tasks);
  const store = createOfficeStore({ viewport: { width: 1280, height: 800 }, paused: true });
  store.getState().openTaskDetail('t');
  renderWithClient(<TaskDetail store={store} />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Pasar a…' }));
  return { fake, user, dialog: screen.getByRole('dialog', { name: 'Pasar a…' }) };
}

describe('HandoffDialog (US6, FR-027)', () => {
  it('leaves out the current agent and disables busy ones with the reason (US6-3)', async () => {
    const { dialog } = await openHandoff([
      makeTask('review', { id: 't', agentId: 'trend-scout' }),
      makeTask('drafting', { id: 'd', title: 'Otra', agentId: 'copywriter' }),
    ]);
    const group = within(dialog).getByRole('radiogroup', { name: 'Agente' });
    expect(within(group).getAllByRole('radio')).toHaveLength(5);
    expect(within(group).queryByRole('radio', { name: /Trend Scout/ })).toBeNull();
    expect(within(group).getByRole('radio', { name: /Copywriter/ })).toHaveProperty(
      'disabled',
      true,
    );
    expect(within(group).getByText('Ocupado con «Otra»')).toBeTruthy();
  });

  it('passes the task with an optional note: drafting, new assignee, handoff in the history (US6-1)', async () => {
    const { fake, user, dialog } = await openHandoff([
      makeTask('review', { id: 't', agentId: 'trend-scout' }),
    ]);
    await user.click(within(dialog).getByRole('radio', { name: /Scriptwriter/ }));
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Nota' }),
      'Guion a partir de esto',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Pasar' }));
    await waitFor(() =>
      expect(fake.tasks()[0]).toMatchObject({ status: 'drafting', assigneeId: 'scriptwriter' }),
    );
    expect(fake.tasks()[0]?.handoffs[0]).toMatchObject({
      fromAgentId: 'trend-scout',
      toAgentId: 'scriptwriter',
      note: 'Guion a partir de esto',
      fromVersion: 1,
    });
    const history = await screen.findByRole('list', { name: 'Historial' });
    expect(
      within(history).getByText(
        /Pasada de Trend Scout a Scriptwriter desde la versión 1: Guion a partir de esto/,
      ),
    ).toBeTruthy();
  });

  it('"Pasar" needs an agent', async () => {
    const { dialog } = await openHandoff([makeTask('review', { id: 't' })]);
    expect(within(dialog).getByRole('button', { name: 'Pasar' })).toHaveProperty('disabled', true);
  });
});
