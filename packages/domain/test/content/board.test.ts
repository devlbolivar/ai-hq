import { expect, it } from 'vitest';
import { marketingTeam } from '../../src/agents/seed';
import { agentName, busyAgents, canDelete, isOverdue, sortCards } from '../../src/content/board';
import { TASK_STATUSES } from '../../src/content/catalog';
import { createTask } from '../../src/content/task';
import type { ContentTask } from '../../src/content/types';

const now = '2026-11-29T00:00:00.000Z';
const base = createTask(
  {
    title: 'El bosque',
    brief: 'Diseñar',
    platform: 'x',
    format: 'post',
    pillar: 'Naturaleza',
    priority: 'med',
    dueDate: null,
    tags: [],
  },
  { id: '9cef38bc-4e56-4c55-a647-62327fb3f70c', now },
);
const today = '2026-11-29';

it('sorts by priority, due date with null last, creation time and id without mutating cards', () => {
  const make = (id: string, patch: Partial<ContentTask> = {}) =>
    Object.freeze({ ...base, ...patch, id });
  const cards = Object.freeze([
    make('low', { priority: 'low', dueDate: '2026-10-01' }),
    make('med'),
    make('late', { priority: 'high', dueDate: '2026-12-01' }),
    make('high-null', { priority: 'high' }),
    make('b', { priority: 'high', dueDate: today }),
    make('a', { priority: 'high', dueDate: today }),
    make('old', { priority: 'high', dueDate: today, createdAt: '2026-11-28T23:59:59Z' }),
    make('after', { priority: 'high', dueDate: today, createdAt: '2026-11-29T00:00:00.001Z' }),
    make('a-zero', { priority: 'high', dueDate: today, createdAt: '2026-11-29T00:00:00Z' }),
  ]);
  expect(sortCards(cards).map(({ id }) => id)).toEqual([
    'old',
    'a',
    'a-zero',
    'b',
    'after',
    'late',
    'high-null',
    'med',
    'low',
  ]);
  expect(cards[0]?.id).toBe('low');
  expect(sortCards([base, base])).toEqual([base, base]);
  expect(sortCards([])).toEqual([]);
});

it.each(TASK_STATUSES)('treats past due dates and deletion correctly in %s', (status) => {
  expect(isOverdue({ ...base, status }, today)).toBe(false);
  expect(isOverdue({ ...base, status, dueDate: today }, today)).toBe(false);
  expect(isOverdue({ ...base, status, dueDate: '2026-11-28' }, today)).toBe(
    status !== 'published' && status !== 'rejected',
  );
  expect(canDelete({ ...base, status })).toBe(status !== 'drafting');
});

it('maps catalog names and reports assigned drafting tasks as busy even when blocked', () => {
  expect(
    busyAgents([
      { ...base, assigneeId: 'copywriter', status: 'drafting' },
      {
        ...base,
        title: 'Portada',
        assigneeId: 'designer',
        status: 'drafting',
        blocked: { reason: 'imported', missing: [], at: now },
      },
      { ...base, assigneeId: 'scriptwriter', status: 'review' },
      { ...base, status: 'drafting' },
    ]),
  ).toEqual({ copywriter: 'El bosque', designer: 'Portada' });
  expect(busyAgents([])).toEqual({});
  for (const agent of marketingTeam) expect(agentName(agent.id)).toBe(agent.name);
  expect(agentName('extra')).toBeNull();
});
