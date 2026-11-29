import type { Page } from '@playwright/test';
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
