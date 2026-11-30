import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ContentTask, Violation } from '@ai-hq/domain';
import { NETWORK_COLORS } from '../../../src/render/palette';
import { Column } from '../../../src/ui/board/Column';
import { TaskCard, type TaskCardProps } from '../../../src/ui/board/TaskCard';
import { blockedTask, makeTask } from '../../fixtures/contentTasks';

afterEach(cleanup);

const NAMES = { scriptwriter: 'Scriptwriter', copywriter: 'Copy Renamed' };

function renderCard(task: ContentTask, props: Partial<TaskCardProps> = {}) {
  const onOpen = vi.fn();
  render(
    <ul>
      <TaskCard
        task={task}
        view="status"
        phase={null}
        nowMs={Date.parse(task.history.at(-1)!.at) + 5 * 60_000}
        today="2026-11-28"
        agentNames={NAMES}
        onOpen={onOpen}
        {...props}
      />
    </ul>,
  );
  return { onOpen, item: screen.getByRole('listitem') };
}

function withViolations(task: ContentTask, violations: Violation[]): ContentTask {
  const outputs = task.outputs.map((o, i) =>
    i === task.outputs.length - 1 ? { ...o, violations } : o,
  );
  return { ...task, outputs };
}

const violation: Violation = {
  rule: 'hashtags',
  field: 'caption',
  actual: 7,
  limit: 5,
  message: 'Demasiados hashtags',
};

describe('TaskCard (FR-030, ui-contract "Tarjeta")', () => {
  it('is a draggable list item whose button is named by the title and opens the task', async () => {
    const { onOpen, item } = renderCard(makeTask('brief', { title: 'Ideas de verano' }));
    expect(item.getAttribute('draggable')).toBe('true');
    await userEvent.click(within(item).getByRole('button', { name: 'Ideas de verano' }));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('shows the network name and color, format and priority', () => {
    const { item } = renderCard(
      makeTask('brief', { platform: 'x', format: 'thread', priority: 'high' }),
    );
    const network = within(item).getByText('X');
    expect(network.style.getPropertyValue('--network-color')).toBe(NETWORK_COLORS.x);
    expect(within(item).getByText('Hilo')).toBeTruthy();
    expect(within(item).getByText('Prioridad alta')).toBeTruthy();
  });

  it('shows the assignee by its current name, and nothing when unassigned', () => {
    renderCard(makeTask('review', { agentId: 'copywriter' }));
    expect(screen.getByText('Copy Renamed')).toBeTruthy();
    cleanup();
    renderCard(makeTask('brief'));
    expect(screen.queryByText('Scriptwriter')).toBeNull();
  });

  it('shows the due date, marked "Vencida" when it passed and the task is not final', () => {
    renderCard(makeTask('brief', { dueDate: '2026-11-30' }));
    expect(screen.getByText('Límite: 30 nov 2026')).toBeTruthy();
    expect(screen.queryByText('Vencida')).toBeNull();
    cleanup();
    renderCard(makeTask('brief', { dueDate: '2026-11-27' }));
    expect(screen.getByText('Vencida')).toBeTruthy();
    cleanup();
    renderCard(makeTask('published', { dueDate: '2026-11-27' }));
    expect(screen.queryByText('Vencida')).toBeNull();
  });

  it('shows the number of violations of the latest version with an accessible label', () => {
    renderCard(withViolations(makeTask('review'), [violation, { ...violation, rule: 'duration' }]));
    expect(screen.getByLabelText('2 incumplimientos').textContent).toBe('⚠ 2');
    cleanup();
    renderCard(withViolations(makeTask('review'), [violation]));
    expect(screen.getByLabelText('1 incumplimiento')).toBeTruthy();
    cleanup();
    renderCard(makeTask('review'));
    expect(screen.queryByText(/⚠/)).toBeNull();
  });

  it('marks a simulated latest version as "Simulado"', () => {
    renderCard(makeTask('review'));
    expect(screen.getByText('Simulado')).toBeTruthy();
    cleanup();
    renderCard(makeTask('brief'));
    expect(screen.queryByText('Simulado')).toBeNull();
  });

  it('shows the time in the current status (FR-010)', () => {
    const task = makeTask('brief');
    const since = Date.parse(task.history.at(-1)!.at);
    renderCard(task, { nowMs: since + 20_000 });
    expect(screen.getByText('ahora')).toBeTruthy();
    cleanup();
    renderCard(task, { nowMs: since + 5 * 60_000 });
    expect(screen.getByText('hace 5 min')).toBeTruthy();
    cleanup();
    renderCard(task, { nowMs: since + 3 * 3_600_000 });
    expect(screen.getByText('hace 3 h')).toBeTruthy();
    cleanup();
    renderCard(task, { nowMs: since + 2 * 86_400_000 });
    expect(screen.getByText('hace 2 d')).toBeTruthy();
  });

  it('in "Redactando" shows the agent phase, and "Bloqueada" when blocked (FR-014)', () => {
    const drafting = makeTask('drafting');
    renderCard(drafting, { phase: { kind: 'to_desk' } });
    expect(screen.getByText('Camino al escritorio')).toBeTruthy();
    cleanup();
    renderCard(drafting, { phase: { kind: 'working', ms: 100 } });
    expect(screen.getByText('Redactando')).toBeTruthy();
    cleanup();
    renderCard(makeTask('review'), { phase: { kind: 'presenting', waitedMs: 0, ms: 10 } });
    expect(screen.getByText('Presentando')).toBeTruthy();
    cleanup();
    renderCard(blockedTask(), { phase: { kind: 'to_desk' } });
    expect(screen.getByText('Bloqueada')).toBeTruthy();
    expect(screen.queryByText('Camino al escritorio')).toBeNull();
  });

  it('in "Programada" shows the scheduled date and time (US5-4)', () => {
    renderCard(makeTask('scheduled'));
    expect(screen.getByText('Programada: 1 dic 2026, 09:30')).toBeTruthy();
  });

  it('shows the status only in the network view', () => {
    renderCard(makeTask('review'));
    expect(screen.queryByText('En revisión')).toBeNull();
    cleanup();
    renderCard(makeTask('review'), { view: 'network' });
    expect(screen.getByText('En revisión')).toBeTruthy();
  });

  it('reports drag start and end with the task id', () => {
    const onDragStart = vi.fn();
    const onDragEnd = vi.fn();
    const task = makeTask('brief', { id: 'drag-me' });
    const { item } = renderCard(task, { onDragStart, onDragEnd });
    const dataTransfer = { setData: vi.fn(), effectAllowed: '' };
    fireEvent.dragStart(item, { dataTransfer });
    expect(onDragStart).toHaveBeenCalledWith('drag-me');
    expect(dataTransfer.setData).toHaveBeenCalledWith('text/plain', 'drag-me');
    fireEvent.dragEnd(item);
    expect(onDragEnd).toHaveBeenCalledTimes(1);
  });
});

describe('Column (FR-029, ui-contract "Columna")', () => {
  it('is a list named with its count and renders the cards in sortCards order', () => {
    const tasks = [
      makeTask('brief', { id: 'low', title: 'Baja', priority: 'low' }),
      makeTask('brief', { id: 'due', title: 'Con fecha', dueDate: '2026-12-01' }),
      makeTask('brief', { id: 'nodue', title: 'Sin fecha' }),
      makeTask('brief', { id: 'high', title: 'Alta', priority: 'high' }),
    ];
    render(
      <Column
        name="Brief"
        tasks={tasks}
        renderCard={(task) => <li key={task.id}>{task.title}</li>}
      />,
    );
    const list = screen.getByRole('list', { name: 'Brief (4)' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Alta', 'Con fecha', 'Sin fecha', 'Baja']);
  });

  it('shows an empty column with count 0', () => {
    render(<Column name="Idea" tasks={[]} renderCard={() => null} />);
    expect(screen.getByRole('list', { name: 'Idea (0)' })).toBeTruthy();
  });
});
