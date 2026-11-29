import { expect, test, type Page } from '@playwright/test';
import { formatForClipboard, type ContentTask } from '@ai-hq/domain';
import { readFile } from 'node:fs/promises';
import {
  FULL_KIT,
  brandKitDialog,
  importBrandKit,
  openBrandKit,
  putBrandKit,
} from './support/brandKit';
import {
  cardOf,
  contentTasks,
  createTaskViaApi,
  dropOnAgent,
  taskByTitle,
  taskPhase,
} from './support/content';
import { openOffice, readHookField } from './support/hook';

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
    column(page, /^Brief \(1\)$/).getByRole('button', { name: 'Reel de lanzamiento', exact: true }),
  ).toBeVisible();

  await createTask(page, { title: 'Ideas de verano', format: 'Reel' });
  await expect(
    column(page, /^Idea \(1\)$/).getByRole('button', { name: 'Ideas de verano', exact: true }),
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

/** Space resumes the office only with the focus outside controls (a dragged card keeps it). */
async function resume(page: Page) {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press(' ');
  await expect.poll(() => readHookField(page, 'paused')).toBe(false);
}

const agent = async (page: Page, id: string) =>
  (await readHookField(page, 'agents')).find((a) => a.id === id)!;

test('US2: drop a card on a character, watch the agent draft it and present it', async ({
  page,
  request,
}) => {
  await createTaskViaApi(request, {
    title: 'Carrusel de recetas',
    brief: 'Tres recetas de diez minutos',
    pillar: 'Recetas rápidas',
  });
  await createTaskViaApi(request, {
    title: 'Short de TikTok',
    platform: 'tiktok',
    format: 'short',
    brief: 'Un truco de cocina',
    pillar: 'Nutrición',
  });
  // Paused so that nobody walks between reading a body position and dropping on it.
  await openOffice(page, { paused: true });
  await page.keyboard.press('b');
  const notice = page.getByRole('region', { name: 'Tablero de contenido' }).getByRole('alert');

  // US2-1: the Scriptwriter takes the brief task.
  await dropOnAgent(page, 'Reel de lanzamiento', 'scriptwriter');
  await expect
    .poll(async () => {
      const task = await taskByTitle(page, 'Reel de lanzamiento');
      return [task.status, task.assigneeId];
    })
    .toEqual(['drafting', 'scriptwriter']);

  // US2-5: an "Idea" card is rejected with its reason and nothing moves.
  await dropOnAgent(page, 'Ideas de verano', 'copywriter');
  await expect(notice).toContainText('Completa el brief y el pilar antes de asignar');
  expect((await taskByTitle(page, 'Ideas de verano')).status).toBe('idea');

  // US2-6: the Scriptwriter is busy.
  await dropOnAgent(page, 'Carrusel de recetas', 'scriptwriter');
  await expect(notice).toContainText('Scriptwriter está ocupado con «Reel de lanzamiento»');

  // US2-7: TikTok is not ready in the brand kit.
  await dropOnAgent(page, 'Short de TikTok', 'copywriter');
  await expect(notice).toContainText('Red no disponible');
  expect((await taskByTitle(page, 'Short de TikTok')).status).toBe('brief');
  expect((await agent(page, 'copywriter')).forced).toBe(false);

  // Resume: the Scriptwriter walks to its desk, drafts, and presents at the whiteboard.
  await resume(page);
  const resumed = Date.now();
  await expect.poll(async () => (await agent(page, 'scriptwriter')).forced).toBe(true);
  expect(Date.now() - resumed).toBeLessThan(1000);
  const id = (await taskByTitle(page, 'Reel de lanzamiento')).id;
  await expect
    .poll(async () => (await taskByTitle(page, 'Reel de lanzamiento')).status, { timeout: 30_000 })
    .toBe('review');
  expect((await taskByTitle(page, 'Reel de lanzamiento')).versions).toBe(1);
  await expect(cardOf(page, 'Reel de lanzamiento').getByText('Simulado')).toBeVisible();
  await expect.poll(() => taskPhase(page, id), { timeout: 10_000 }).toMatch(/presenting|done/);
});

test('US2-8: after a reload during "Redactando" the same agent goes back to its desk and finishes', async ({
  page,
  request,
}) => {
  const envelope = await (await request.get('/api/tasks')).json();
  const task = (
    envelope as { tasks: { task: { id: string; title: string }; revision: number }[] }
  ).tasks.find((e) => e.task.title === 'Carrusel de recetas')!;
  const assigned = await request.post(`/api/tasks/${task.task.id}/assign`, {
    data: { agentId: 'copywriter', expectedRevision: task.revision },
  });
  expect(assigned.status()).toBe(200);

  await openOffice(page);
  await expect.poll(async () => (await agent(page, 'copywriter')).forced).toBe(true);
  await page.reload();
  await page.waitForFunction(
    () => (window as unknown as { __AIHQ__?: { ready: boolean } }).__AIHQ__?.ready,
  );
  expect((await taskByTitle(page, 'Carrusel de recetas')).assigneeId).toBe('copywriter');
  await expect.poll(async () => (await agent(page, 'copywriter')).forced).toBe(true);
  await expect
    .poll(async () => (await taskByTitle(page, 'Carrusel de recetas')).status, { timeout: 30_000 })
    .toBe('review');
});

test('SC-008: a card dropped on each of the 6 agents is assigned to the one under the pointer', async ({
  page,
  request,
}) => {
  const team = [
    'head-of-marketing',
    'trend-scout',
    'copywriter',
    'scriptwriter',
    'designer',
    'community-manager',
  ];
  for (const id of team) {
    await createTaskViaApi(request, {
      title: `Batería ${id}`,
      brief: 'Prueba',
      pillar: 'Nutrición',
    });
  }
  await openOffice(page, { paused: true });
  await page.keyboard.press('b');
  for (const id of team) {
    await dropOnAgent(page, `Batería ${id}`, id);
    await expect.poll(async () => (await taskByTitle(page, `Batería ${id}`)).assigneeId).toBe(id);
  }
  await resume(page);
  const resumed = Date.now();
  await expect
    .poll(async () => (await readHookField(page, 'agents')).every((a) => a.forced))
    .toBe(true);
  expect(Date.now() - resumed).toBeLessThan(1000);
  // Let every draft reach review so the next stories start with free agents.
  await expect
    .poll(
      async () =>
        (await contentTasks(page))
          .filter((t) => t.title.startsWith('Batería '))
          .every((t) => t.status === 'review'),
      { timeout: 60_000 },
    )
    .toBe(true);
});

const detail = (page: Page, title: string) => page.getByRole('dialog', { name: title });

test('US3: request changes, get version 2 with the feedback, approve; reject another task', async ({
  page,
}) => {
  await openOffice(page);
  await page.keyboard.press('b');
  await cardOf(page, 'Reel de lanzamiento')
    .getByRole('button', { name: 'Reel de lanzamiento', exact: true })
    .click();
  const review = detail(page, 'Reel de lanzamiento');
  await expect(review.getByText(/^Versión 1 de 1 · Scriptwriter/)).toBeVisible();

  await review.getByRole('button', { name: 'Pedir cambios' }).click();
  const feedback = page.getByRole('dialog', { name: 'Pedir cambios' });
  await feedback.getByRole('textbox', { name: 'Feedback' }).fill('Hook más corto, sin emojis');
  await feedback.getByRole('button', { name: 'Enviar' }).click();
  await expect
    .poll(async () => (await taskByTitle(page, 'Reel de lanzamiento')).status)
    .toBe('drafting');
  // The same agent goes back to its desk and rewrites it (PROMPT e2e 2, SC-006).
  await expect.poll(async () => (await agent(page, 'scriptwriter')).forced).toBe(true);
  await expect
    .poll(async () => (await taskByTitle(page, 'Reel de lanzamiento')).versions, {
      timeout: 30_000,
    })
    .toBe(2);
  await expect(review.getByText(/^Versión 2 de 2 · Scriptwriter/)).toBeVisible();
  await expect(
    review
      .getByRole('list', { name: 'Notas del borrador' })
      .getByText('Cambios aplicados: Hook más corto, sin emojis'),
  ).toBeVisible();

  await review.getByRole('button', { name: 'Aprobar' }).click();
  await expect
    .poll(async () => (await taskByTitle(page, 'Reel de lanzamiento')).status)
    .toBe('approved');
  await page.keyboard.press('Escape');

  // Another task: rejected with a reason, and no copy or export afterwards (US3-6).
  const title = 'Batería head-of-marketing';
  await cardOf(page, title).getByRole('button', { name: title, exact: true }).click();
  await detail(page, title).getByRole('button', { name: 'Rechazar' }).click();
  const confirm = page.getByRole('alertdialog', { name: '¿Rechazar la tarea?' });
  await confirm.getByRole('textbox', { name: 'Motivo (opcional)' }).fill('No encaja este mes');
  await confirm.getByRole('button', { name: 'Rechazar' }).click();
  await expect.poll(async () => (await taskByTitle(page, title)).status).toBe('rejected');
  await expect(detail(page, title).getByRole('button', { name: 'Copiar' })).toHaveCount(0);
  await expect(detail(page, title).getByRole('button', { name: /Exportar/ })).toHaveCount(0);
});

test('US4: drag cards between columns and move one with the keyboard', async ({ page }) => {
  // Wide enough for "Idea" … "Aprobada" side by side on the board (it scrolls horizontally).
  await page.setViewportSize({ width: 1920, height: 1080 });
  await openOffice(page);
  await page.keyboard.press('b');
  const columnList = (name: string) =>
    board(page).getByRole('list', { name: new RegExp(`^${name} \\(\\d+\\)$`) });

  // US4-3: "Idea" → "Aprobada" is rejected with the reason; the card stays.
  await cardOf(page, 'Ideas de verano').dragTo(columnList('Aprobada'));
  await expect(board(page).getByRole('alert')).toContainText(
    'Una tarea solo se aprueba desde En revisión',
  );
  expect((await taskByTitle(page, 'Ideas de verano')).status).toBe('idea');

  // US4-1: a review card dropped on "Aprobada" is approved.
  await cardOf(page, 'Carrusel de recetas').dragTo(columnList('Aprobada'));
  await expect
    .poll(async () => (await taskByTitle(page, 'Carrusel de recetas')).status)
    .toBe('approved');

  // US4-5: the same with the keyboard through "Mover…".
  const title = 'Batería trend-scout';
  await cardOf(page, title)
    .getByRole('button', { name: `Mover «${title}»…` })
    .focus();
  await page.keyboard.press('Enter');
  const menu = page.getByRole('menu', { name: `Mover «${title}»` });
  await expect(menu.getByRole('menuitem').first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('menuitem', { name: 'Rechazada' })).toBeFocused();
  await page.keyboard.press('Enter');
  const confirm = page.getByRole('alertdialog', { name: '¿Rechazar la tarea?' });
  await confirm.getByRole('button', { name: 'Rechazar' }).click();
  await expect.poll(async () => (await taskByTitle(page, title)).status).toBe('rejected');
});

test('US5: copy, export, schedule and publish the approved task (PROMPT e2e 1)', async ({
  page,
  request,
}) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openOffice(page);
  await page.keyboard.press('b');
  const title = 'Reel de lanzamiento';
  await cardOf(page, title).getByRole('button', { name: title, exact: true }).click();
  const dialog = detail(page, title);

  await dialog.getByRole('button', { name: 'Copiar' }).click();
  await expect(dialog.getByRole('status')).toHaveText('Copiado');
  const { tasks } = (await (await request.get('/api/tasks')).json()) as {
    tasks: { task: ContentTask }[];
  };
  const approved = tasks.find((e) => e.task.title === title)!.task;
  const expected = formatForClipboard(approved);
  expect(expected.ok).toBe(true);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    expected.ok ? expected.text : '',
  );

  const downloading = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Exportar .md' }).click();
  const file = await downloading;
  expect(file.suggestedFilename()).toMatch(
    /^ai-hq-instagram-reel-reel-de-lanzamiento-\d{4}-\d{2}-\d{2}\.md$/,
  );

  await dialog.getByRole('button', { name: 'Programar' }).click();
  const scheduleDialog = page.getByRole('dialog', { name: 'Programar' });
  const tomorrow = await page.evaluate(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  });
  await scheduleDialog.getByLabel('Fecha').fill(tomorrow);
  await scheduleDialog.getByRole('button', { name: 'Programar' }).click();
  await expect.poll(async () => (await taskByTitle(page, title)).status).toBe('scheduled');

  await dialog.getByRole('button', { name: 'Marcar publicada' }).click();
  const publishDialog = page.getByRole('dialog', { name: 'Marcar publicada' });
  await publishDialog
    .getByRole('textbox', { name: 'Link de la publicación (opcional)' })
    .fill('https://example.com/p/1');
  await publishDialog.getByRole('button', { name: 'Marcar publicada' }).click();
  await expect.poll(async () => (await taskByTitle(page, title)).status).toBe('published');
  await expect(dialog.getByRole('link', { name: 'https://example.com/p/1' })).toBeVisible();
});

test('US6: hand a Trend Scout task to the Scriptwriter, who starts from version 1', async ({
  page,
  request,
}) => {
  const scout = 'Investigación de tendencias';
  const response = await request.post('/api/tasks', {
    data: {
      title: scout,
      brief: 'Tendencias de cocina de otoño',
      platform: 'instagram',
      format: 'carousel',
      pillar: 'Nutrición',
      priority: 'med',
      dueDate: null,
      tags: [],
    },
  });
  const created = (await response.json()) as { task: { id: string }; revision: number };
  await request.post(`/api/tasks/${created.task.id}/assign`, {
    data: { agentId: 'trend-scout', expectedRevision: created.revision },
  });
  // Opened after the API writes: the page reads them on load.
  await openOffice(page);
  await page.keyboard.press('b');
  await expect
    .poll(async () => (await taskByTitle(page, scout)).status, { timeout: 30_000 })
    .toBe('review');

  await cardOf(page, scout).getByRole('button', { name: scout, exact: true }).click();
  const dialog = detail(page, scout);
  await dialog.getByRole('button', { name: 'Pasar a…' }).click();
  const handoff = page.getByRole('dialog', { name: 'Pasar a…' });
  await expect(handoff.getByRole('radio', { name: /Trend Scout/ })).toHaveCount(0);
  await handoff.getByRole('radio', { name: /Scriptwriter/ }).check();
  await handoff.getByRole('textbox', { name: 'Nota' }).fill('Convierte esto en un guion');
  await handoff.getByRole('button', { name: 'Pasar' }).click();
  await expect
    .poll(async () => {
      const task = await taskByTitle(page, scout);
      return [task.status, task.assigneeId];
    })
    .toEqual(['drafting', 'scriptwriter']);
  await expect.poll(async () => (await agent(page, 'scriptwriter')).forced).toBe(true);
  await expect
    .poll(async () => (await taskByTitle(page, scout)).versions, { timeout: 30_000 })
    .toBe(2);
  const notes = dialog.getByRole('list', { name: 'Notas del borrador' });
  await expect(notes.getByText(/^Parte de la versión 1 de Trend Scout/)).toBeVisible();
});

test('export/import v2: tasks come back, a drafting one comes back blocked, a v1 file keeps them (FR-040, FR-041)', async ({
  page,
  request,
}) => {
  const draftingTitle = 'En redacción al exportar';
  const created = (await (
    await request.post('/api/tasks', {
      data: {
        title: draftingTitle,
        brief: 'Se exporta a medias',
        platform: 'instagram',
        format: 'post',
        pillar: 'Nutrición',
        priority: 'med',
        dueDate: null,
        tags: [],
      },
    })
  ).json()) as { task: { id: string }; revision: number };
  await request.post(`/api/tasks/${created.task.id}/assign`, {
    data: { agentId: 'designer', expectedRevision: created.revision },
  });

  // Paused: the designer must not finish the draft while we export and import.
  await openBrandKit(page);
  const dialog = brandKitDialog(page);
  const downloading = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Exportar JSON' }).click();
  const path = await (await downloading).path();
  const text = await readFile(path, 'utf8');
  const file = JSON.parse(text) as {
    version: number;
    sections: { brandKit?: unknown; contentTasks?: { task: { title: string } }[] };
  };
  expect(file.version).toBe(2);
  expect(file.sections.brandKit).toBeDefined();
  const count = file.sections.contentTasks!.length;
  expect(file.sections.contentTasks!.map((e) => e.task.title)).toContain('Ideas de verano');
  expect(text).not.toContain('\n');

  // Delete a task, then import the file: it is back.
  const listed = (await (await request.get('/api/tasks')).json()) as {
    tasks: { task: { id: string; title: string }; revision: number }[];
  };
  const idea = listed.tasks.find((e) => e.task.title === 'Ideas de verano')!;
  const removed = await request.delete(
    `/api/tasks/${idea.task.id}?expectedRevision=${idea.revision}`,
    {
      headers: { 'content-type': 'application/json' },
    },
  );
  expect(removed.status()).toBe(204);

  await dialog.locator('input[type="file"]').setInputFiles(path);
  await page
    .getByRole('alertdialog', { name: `¿Sustituir el brand kit y todas las tareas (${count})?` })
    .getByRole('button', { name: 'Confirmar' })
    .click();
  await expect(dialog.getByText('Brand kit y tareas importados')).toBeVisible();
  await expect.poll(async () => (await contentTasks(page)).length).toBe(count);
  expect((await taskByTitle(page, 'Ideas de verano')).status).toBe('idea');
  expect(await taskByTitle(page, draftingTitle)).toMatchObject({
    status: 'drafting',
    blocked: true,
  });

  // The imported drafting task waits for "Reintentar" (FR-041).
  await page.keyboard.press('Escape');
  await page.keyboard.press('b');
  await cardOf(page, draftingTitle)
    .getByRole('button', { name: draftingTitle, exact: true })
    .click();
  const detailDialog = detail(page, draftingTitle);
  await expect(detailDialog.getByRole('alert')).toContainText(
    'Importada mientras se redactaba: pulsa Reintentar',
  );
  await expect(detailDialog.getByRole('button', { name: 'Reintentar' })).toBeVisible();

  // A 003 (v1) file only replaces the brand kit: the tasks stay (PROMPT e2e 3).
  await importBrandKit(request, FULL_KIT);
  const after = (await (await request.get('/api/tasks')).json()) as { tasks: unknown[] };
  expect(after.tasks).toHaveLength(count);
});
