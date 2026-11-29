import { PRIORITIES } from './catalog';
import { findMarketingAgent } from './task';
import type { BusyAgents, ContentTask } from './types';

function compare(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function compareDates(left: string | null, right: string | null): number {
  if (left === right) return 0;
  if (left === null) return 1;
  if (right === null) return -1;
  return compare(left, right);
}

function instantKey(value: string): string {
  const [seconds, fraction = ''] = value.slice(0, -1).split('.');
  return seconds + fraction.replace(/0+$/u, '');
}

export function sortCards(tasks: readonly ContentTask[]): ContentTask[] {
  return [...tasks].sort(
    (left, right) =>
      PRIORITIES.indexOf(left.priority) - PRIORITIES.indexOf(right.priority) ||
      compareDates(left.dueDate, right.dueDate) ||
      compare(instantKey(left.createdAt), instantKey(right.createdAt)) ||
      compare(left.id, right.id),
  );
}

export function isOverdue(task: ContentTask, today: string): boolean {
  return (
    task.dueDate !== null &&
    task.dueDate < today &&
    task.status !== 'rejected' &&
    task.status !== 'published'
  );
}

export function busyAgents(tasks: readonly ContentTask[]): BusyAgents {
  return Object.fromEntries(
    tasks.flatMap(({ status, assigneeId, title }) =>
      status === 'drafting' && assigneeId !== null ? [[assigneeId, title]] : [],
    ),
  );
}

export function canDelete(task: ContentTask): boolean {
  return task.status !== 'drafting';
}

export function agentName(agentId: string): string | null {
  return findMarketingAgent(agentId)?.name ?? null;
}
