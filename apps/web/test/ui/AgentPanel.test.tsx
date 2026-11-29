import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { createOfficeStore } from '../../src/state/store';
import userEvent from '@testing-library/user-event';
import { AgentPanel } from '../../src/ui/AgentPanel';
import { renderWithClient } from '../renderWithClient';
import { blockedTask, makeTask } from '../fixtures/contentTasks';
import { fakeTaskServer } from '../msw/contentTasks';

afterEach(cleanup);

const viewport = { width: 1280, height: 800 };

describe('AgentPanel (FR-033, spec Assumptions: selected agent panel)', () => {
  it('is hidden without a selection', () => {
    renderWithClient(<AgentPanel store={createOfficeStore({ viewport, paused: true })} />);
    expect(screen.queryByRole('region', { name: 'Agente seleccionado' })).toBeNull();
  });

  it('shows the name, role and Spanish status of the selected agent', () => {
    const store = createOfficeStore({ viewport, paused: true });
    renderWithClient(<AgentPanel store={store} />);
    act(() => store.getState().select('copywriter'));
    const panel = screen.getByRole('region', { name: 'Agente seleccionado' });
    expect(panel.textContent).toContain('Copywriter');
    expect(panel.textContent).toContain('Redactor');
    expect(panel.textContent).toContain('Desocupado');
    const { sim } = store.getState();
    act(() =>
      store.setState({
        sim: {
          ...sim,
          agents: sim.agents.map((a) => (a.id === 'copywriter' ? { ...a, status: 'working' } : a)),
        },
      }),
    );
    expect(panel.textContent).toContain('Trabajando');
  });
});

describe('AgentPanel — edit button', () => {
  it('opens the editor of the selected agent', async () => {
    const { default: userEvent } = await import('@testing-library/user-event');
    const store = createOfficeStore({ viewport, paused: true });
    renderWithClient(<AgentPanel store={store} />);
    act(() => store.getState().select('copywriter'));
    await userEvent.click(screen.getByRole('button', { name: 'Editar' }));
    expect(store.getState().editor).toEqual({ agentId: 'copywriter' });
  });
});

describe('AgentPanel — debug orders (FR-034, US5-5)', () => {
  it('offers no orders while debug mode is off', () => {
    const store = createOfficeStore({ viewport, paused: true });
    renderWithClient(<AgentPanel store={store} />);
    act(() => store.getState().select('copywriter'));
    expect(screen.queryByRole('group', { name: 'Órdenes de depuración' })).toBeNull();
  });

  it.each([
    ['Trabajar', { type: 'activity', activity: 'work' }],
    ['Reunión', { type: 'activity', activity: 'meeting' }],
    ['Descanso', { type: 'activity', activity: 'break' }],
    ['Entregar a revisión', { type: 'activity', activity: 'review' }],
    ['Volver a idle', { type: 'idle' }],
  ] as const)('"%s" sends the matching order', async (label, order) => {
    const { default: userEvent } = await import('@testing-library/user-event');
    const store = createOfficeStore({ viewport, paused: true });
    const sent: unknown[] = [];
    store.setState({ sendOrder: (agentId, o) => (sent.push([agentId, o]), null) });
    renderWithClient(<AgentPanel store={store} />);
    act(() => {
      store.getState().select('copywriter');
      store.getState().toggleDebug();
    });
    const group = screen.getByRole('group', { name: 'Órdenes de depuración' });
    await userEvent.click(within(group).getByRole('button', { name: label }));
    expect(sent).toEqual([['copywriter', order]]);
  });
});

describe('AgentPanel — "Ver contexto" (003, FR-021)', () => {
  it('opens the context dialog of the selected agent', async () => {
    const store = createOfficeStore({ viewport, paused: true });
    renderWithClient(<AgentPanel store={store} />);
    act(() => store.getState().select('copywriter'));
    screen.getByRole('button', { name: 'Ver contexto' }).click();
    expect(store.getState().contextAgentId).toBe('copywriter');
  });
});

describe('AgentPanel — task in progress (004, FR-014, ui-contract "Panel del agente")', () => {
  const selected = (id = 'scriptwriter') => {
    const store = createOfficeStore({ viewport, paused: true });
    store.getState().select(id);
    return store;
  };

  it('shows "Redactando «título»" with the phase, and opens the task', async () => {
    fakeTaskServer([makeTask('drafting', { id: 't', title: 'Guion de otoño' })]);
    const store = selected();
    store.getState().setTaskPhases({ t: { kind: 'to_desk' } });
    renderWithClient(<AgentPanel store={store} />);
    const line = await screen.findByRole('button', { name: /Redactando «Guion de otoño»/ });
    expect(line.textContent).toContain('Camino al escritorio');
    act(() => store.getState().setTaskPhases({ t: { kind: 'working', ms: 5 } }));
    expect(line.textContent).toContain('Redactando');
    await userEvent.click(line);
    expect(store.getState().taskDialog).toEqual({ kind: 'detail', taskId: 't' });
  });

  it('shows "Bloqueada" for a blocked task', async () => {
    fakeTaskServer([blockedTask({ id: 't', title: 'Guion' })]);
    renderWithClient(<AgentPanel store={selected()} />);
    const line = await screen.findByRole('button', { name: /Redactando «Guion»/ });
    expect(line.textContent).toContain('Bloqueada');
  });

  it('shows "Presentando en la pizarra" while presenting a reviewed draft', async () => {
    fakeTaskServer([makeTask('review', { id: 't', title: 'Guion' })]);
    const store = selected();
    store.getState().setTaskPhases({ t: { kind: 'presenting', waitedMs: 0, ms: 0 } });
    renderWithClient(<AgentPanel store={store} />);
    const line = await screen.findByRole('button', { name: /«Guion»/ });
    expect(line.textContent).toContain('Presentando en la pizarra');
  });

  it('shows nothing when the agent has no task in progress', async () => {
    fakeTaskServer([makeTask('drafting', { id: 't', agentId: 'copywriter' })]);
    renderWithClient(<AgentPanel store={selected()} />);
    await screen.findByRole('region', { name: 'Agente seleccionado' });
    expect(screen.queryByRole('button', { name: /Redactando/ })).toBeNull();
  });
});
