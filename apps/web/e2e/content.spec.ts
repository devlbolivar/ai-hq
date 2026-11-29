import { expect, test, type Page } from '@playwright/test';
import { FULL_KIT, putBrandKit } from './support/brandKit';
import { contentTasks } from './support/content';
import { openOffice } from './support/hook';

// 004 content pipeline (US1–US6). Serial: every test builds on the tasks of the previous ones,
// after the `brand-kit` project (which leaves a saved brand kit).
test.describe.configure({ mode: 'serial' });

// A known, complete brand kit (pillars Recetas rápidas, Batch cooking, Nutrición).
test.beforeAll(async ({ request }) => {
  await putBrandKit(request, FULL_KIT);
});

const board = (page: Page) => page.getByRole('region', { name: 'Tablero de contenido' });
const column = (page: Page, name: RegExp) => board(page).getByRole('list', { name });
const newTaskDialog = (page: Page) => page.getByRole('dialog', { name: 'Nueva tarea' });

async function createTask(
  page: Page,
  task: { title: string; network?: string; format: string; brief?: string; pillar?: string },
) {
  await page.keyboard.press('n');
  const dialog = newTaskDialog(page);
  await expect(dialog).toBeVisible();
  await dialog.getByRole('textbox', { name: 'Título' }).fill(task.title);
  if (task.network)
    await dialog.getByRole('combobox', { name: 'Red' }).selectOption({ label: task.network });
  await dialog.getByRole('combobox', { name: 'Formato' }).selectOption({ label: task.format });
  if (task.brief) await dialog.getByRole('textbox', { name: 'Brief' }).fill(task.brief);
  if (task.pillar)
    await dialog.getByRole('combobox', { name: 'Pilar' }).selectOption({ label: task.pillar });
  await dialog.getByRole('button', { name: 'Guardar' }).click();
  await expect(dialog).toBeHidden();
}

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

test('US1: create tasks, see them by status and by network, and keep them after a reload', async ({
  page,
}) => {
  await openOffice(page);
  await page.keyboard.press('b');
  await expect(board(page)).toBeVisible();

  await createTask(page, {
    title: 'Reel de lanzamiento',
    format: 'Reel',
    brief: 'Presentar el batch cooking del domingo',
    pillar: 'Batch cooking',
  });
  await expect(
    column(page, /^Brief \(1\)$/).getByRole('button', { name: 'Reel de lanzamiento' }),
  ).toBeVisible();

  await createTask(page, { title: 'Ideas de verano', format: 'Reel' });
  await expect(
    column(page, /^Idea \(1\)$/).getByRole('button', { name: 'Ideas de verano' }),
  ).toBeVisible();

  await board(page).getByRole('radio', { name: 'Por red' }).check();
  const instagram = column(page, /^Instagram \(2\)$/);
  await expect(instagram.getByText('Brief', { exact: true })).toBeVisible();
  await expect(instagram.getByText('Idea', { exact: true })).toBeVisible();

  const before = await contentTasks(page);
  expect(before.map((t) => [t.title, t.status])).toEqual([
    ['Reel de lanzamiento', 'brief'],
    ['Ideas de verano', 'idea'],
  ]);

  await page.reload();
  await page.waitForFunction(
    () => (window as unknown as { __AIHQ__?: { ready: boolean } }).__AIHQ__?.ready,
  );
  await page.getByRole('button', { name: 'Tablero' }).click();
  await expect(column(page, /^Brief \(1\)$/)).toBeVisible();
  await expect.poll(() => contentTasks(page)).toEqual(before);
  // Restart survival is covered by the server tests (apps/server/test/server.test.ts).
});
