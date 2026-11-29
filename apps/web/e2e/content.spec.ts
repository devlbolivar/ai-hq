import { expect, test } from '@playwright/test';
import { contentTasks } from './support/content';
import { openOffice } from './support/hook';

// 004 content pipeline (US1–US6). Serial: every test builds on the tasks of the previous ones,
// after the `brand-kit` project (which leaves a saved brand kit).
test.describe.configure({ mode: 'serial' });

test('the task API answers through the preview proxy and "Tablero" opens the board', async ({
  page,
  request,
}) => {
  const response = await request.get('/api/tasks');
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ tasks: [] });

  await openOffice(page);
  const toggle = page.getByRole('button', { name: 'Tablero' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await expect(page.getByRole('region', { name: 'Tablero de contenido' })).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  expect(await contentTasks(page)).toEqual([]);
});
