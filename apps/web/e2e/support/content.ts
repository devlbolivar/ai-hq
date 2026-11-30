import { expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import type { Point } from '@ai-hq/domain';

/** One task as the hook publishes it (004 ui-contract "Hook de pruebas"). */
export interface TaskSnapshot {
  id: string;
  title: string;
  status: string;
  assigneeId: string | null;
  blocked: boolean;
  versions: number;
  revision: number;
}

interface ContentHook {
  contentTasks(): TaskSnapshot[];
  taskPhase(taskId: string): string | null;
  screenPointOfAgent(agentId: string): Point;
}

export function contentTasks(page: Page): Promise<TaskSnapshot[]> {
  return page.evaluate(() =>
    (window as unknown as { __AIHQ__: ContentHook }).__AIHQ__.contentTasks(),
  );
}

export function taskPhase(page: Page, taskId: string): Promise<string | null> {
  return page.evaluate(
    (id) => (window as unknown as { __AIHQ__: ContentHook }).__AIHQ__.taskPhase(id),
    taskId,
  );
}

export function screenPointOfAgent(page: Page, agentId: string): Promise<Point> {
  return page.evaluate(
    (id) => (window as unknown as { __AIHQ__: ContentHook }).__AIHQ__.screenPointOfAgent(id),
    agentId,
  );
}

export interface NewTask {
  title: string;
  platform?: string;
  format?: string;
  brief?: string;
  pillar?: string;
}

/** Creates a task through the real API (faster than the form); returns its id. */
export async function createTaskViaApi(request: APIRequestContext, task: NewTask): Promise<string> {
  const response = await request.post('/api/tasks', {
    data: {
      title: task.title,
      brief: task.brief ?? '',
      platform: task.platform ?? 'instagram',
      format: task.format ?? 'reel',
      pillar: task.pillar ?? '',
      priority: 'med',
      dueDate: null,
      tags: [],
    },
  });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { task: { id: string } }).task.id;
}

/** The card of a task on the open board. */
export function cardOf(page: Page, title: string): Locator {
  return page
    .getByRole('region', { name: 'Tablero de contenido' })
    .getByRole('listitem')
    .filter({ has: page.getByRole('button', { name: title, exact: true }) });
}

/** Drags a card with native drag and drop and drops it on the body of an agent. */
export async function dropOnAgent(page: Page, title: string, agentId: string): Promise<void> {
  const point = await screenPointOfAgent(page, agentId);
  await cardOf(page, title).dragTo(page.locator('canvas'), { targetPosition: point });
}

export async function taskByTitle(page: Page, title: string): Promise<TaskSnapshot> {
  const task = (await contentTasks(page)).find((t) => t.title === title);
  if (!task) throw new Error(`no task "${title}"`);
  return task;
}
