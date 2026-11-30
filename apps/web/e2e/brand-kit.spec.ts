import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  addItem,
  brandKitDialog,
  FULL_KIT,
  openBrandKit,
  putBrandKit,
  saveBrandKit,
  savedBrandKit,
} from './support/brandKit';
import { cleanSystemPrompt, marketingTeam, ZERO_INVENTION_RULE } from '@ai-hq/domain';
import { openOffice, readSelection } from './support/hook';

/**
 * Brand kit e2e (003). Project `brand-kit`: runs after `chromium` against the same server, so the
 * 001–002 e2e always see an empty database (research R10). Tests are serial and set their state
 * through the real API.
 */
test.describe.configure({ mode: 'serial' });

test.describe('brand kit', () => {
  test('first run: the server behind the preview proxy has no brand kit', async ({ request }) => {
    const response = await request.get('/api/brand-kit');
    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual({ state: 'missing' });
  });
});

test.describe('US1 — definir mi marca y guardarla', () => {
  test('first run: empty form, "Incompleto" and what is missing (US1-1)', async ({ page }) => {
    await openBrandKit(page);
    const dialog = brandKitDialog(page);
    await expect(dialog.getByRole('textbox', { name: 'Nicho' })).toHaveValue('');
    const status = dialog.getByRole('status', { name: 'Estado del brand kit' });
    await expect(status.getByText('Incompleto')).toBeVisible();
    await expect(status.getByText(/Qué falta \(\d+\)/)).toBeVisible();
    await expect(
      page
        .getByRole('region', { name: 'Generación bloqueada' })
        .getByText('Generación bloqueada: crea tu brand kit'),
    ).toBeVisible();
  });

  test('a partial save keeps the niche after a reload (US1-4)', async ({ page }) => {
    await openBrandKit(page);
    await brandKitDialog(page).getByRole('textbox', { name: 'Nicho' }).fill('Cocina vegana');
    await saveBrandKit(page);
    await openBrandKit(page);
    await expect(brandKitDialog(page).getByRole('textbox', { name: 'Nicho' })).toHaveValue(
      'Cocina vegana',
    );
    await expect(
      brandKitDialog(page)
        .getByRole('status', { name: 'Estado del brand kit' })
        .getByText('Incompleto'),
    ).toBeVisible();
  });

  test('fill every brand field, save and reload: same values in the same order (US1-2)', async ({
    page,
  }) => {
    test.setTimeout(60_000); // fills about twenty fields one by one
    await openBrandKit(page);
    const dialog = brandKitDialog(page);
    await dialog.getByRole('textbox', { name: 'Audiencia' }).fill('Familias con poco tiempo');
    await dialog.getByRole('textbox', { name: 'Voz y tono' }).fill('Cercana y práctica');
    await addItem(page, 'Añadir ejemplo «sí»', 'Ejemplo «sí» 1', 'Hoy cocinamos en 15 minutos');
    await addItem(page, 'Añadir ejemplo «sí»', 'Ejemplo «sí» 2', '¡A la mesa!');
    await addItem(page, 'Añadir ejemplo «no»', 'Ejemplo «no» 1', 'Compra ya');
    await addItem(page, 'Añadir ejemplo «no»', 'Ejemplo «no» 2', 'Oferta irrepetible');
    await addItem(page, 'Añadir pilar', 'Pilar 1', 'Recetas rápidas');
    await addItem(page, 'Añadir pilar', 'Pilar 2', 'Batch cooking');
    await addItem(page, 'Añadir pilar', 'Pilar 3', 'Nutrición');
    await addItem(page, 'Añadir CTA', 'CTA 1', 'Guarda la receta');
    await addItem(page, 'Añadir CTA', 'CTA 2', 'Comparte con tu familia');
    await addItem(page, 'Añadir palabra prohibida', 'Palabra prohibida 1', 'milagro');
    await dialog.getByRole('button', { name: 'Añadir link' }).click();
    await dialog.getByRole('textbox', { name: 'Link 1: dirección' }).fill('https://ejemplo.com');
    await dialog.getByRole('combobox', { name: 'Añadir idioma' }).selectOption('Español');
    await saveBrandKit(page);

    await page.reload();
    await openBrandKit(page);
    const reloaded = brandKitDialog(page);
    await expect(reloaded.getByRole('textbox', { name: 'Audiencia' })).toHaveValue(
      'Familias con poco tiempo',
    );
    await expect(reloaded.getByRole('textbox', { name: 'Ejemplo «sí» 2' })).toHaveValue(
      '¡A la mesa!',
    );
    await expect(reloaded.getByRole('textbox', { name: 'Ejemplo «no» 1' })).toHaveValue(
      'Compra ya',
    );
    for (const [index, value] of ['Recetas rápidas', 'Batch cooking', 'Nutrición'].entries()) {
      await expect(reloaded.getByRole('textbox', { name: `Pilar ${index + 1}` })).toHaveValue(
        value,
      );
    }
    await expect(reloaded.getByRole('textbox', { name: 'CTA 2' })).toHaveValue(
      'Comparte con tu familia',
    );
    await expect(reloaded.getByRole('textbox', { name: 'Palabra prohibida 1' })).toHaveValue(
      'milagro',
    );
    await expect(reloaded.getByRole('textbox', { name: 'Link 1: dirección' })).toHaveValue(
      'https://ejemplo.com',
    );
    await expect(reloaded.getByText('Español (principal)')).toBeVisible();
  });

  test('an invalid link and a repeated pillar block the save with errors (US1-5)', async ({
    page,
    request,
  }) => {
    const before = await savedBrandKit(request);
    await openBrandKit(page);
    const dialog = brandKitDialog(page);
    await dialog.getByRole('textbox', { name: 'Link 1: dirección' }).fill('ejemplo.com');
    await addItem(page, 'Añadir pilar', 'Pilar 4', ' recetas rápidas ');
    await dialog.getByRole('button', { name: 'Guardar' }).click();
    await expect(dialog.getByRole('textbox', { name: 'Pilar 4' })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    await expect(dialog.getByRole('textbox', { name: 'Link 1: dirección' })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    await expect(dialog.getByRole('textbox', { name: 'Pilar 4' })).toBeFocused();
    expect(await savedBrandKit(request)).toEqual(before);
  });

  test('office shortcuts do not act while the form is open; Esc closes it (US1-7)', async ({
    page,
  }) => {
    await openBrandKit(page);
    const paused = () =>
      page.evaluate(() => (window as unknown as { __AIHQ__: { paused: boolean } }).__AIHQ__.paused);
    const selected = () => readSelection(page);
    const before = { paused: await paused(), selection: await selected() };
    const niche = brandKitDialog(page).getByRole('textbox', { name: 'Nicho' });
    await niche.focus();
    await page.keyboard.press('End');
    await page.keyboard.press('Space');
    await page.keyboard.press('1');
    // The keys write in the field…
    await expect(niche).toHaveValue('Cocina vegana 1');
    // …Tab moves the focus inside the form…
    await page.keyboard.press('Tab');
    await expect(brandKitDialog(page).getByRole('textbox', { name: 'Audiencia' })).toBeFocused();
    // …and none of them acts on the office.
    expect(await paused()).toBe(before.paused);
    expect(await selected()).toEqual(before.selection);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('alertdialog')).toBeVisible();
    await page.getByRole('button', { name: 'Confirmar' }).click();
    await expect(brandKitDialog(page)).toBeHidden();
  });
});

test.describe('US2 — configurar mis redes', () => {
  test('Instagram and LinkedIn active with their profile; the other 3 inactive after a reload (US2-1, US2-2, US2-4)', async ({
    page,
  }) => {
    await openBrandKit(page);
    const dialog = brandKitDialog(page);
    for (const name of ['Instagram', 'TikTok', 'YouTube', 'LinkedIn', 'X']) {
      await expect(dialog.getByRole('group', { name, exact: true })).toContainText('Inactiva');
    }
    await dialog.getByRole('checkbox', { name: 'Usar Instagram' }).check();
    await dialog.getByRole('textbox', { name: 'Instagram: handle' }).fill('mi.marca');
    await dialog.getByRole('combobox', { name: 'Instagram: objetivo' }).selectOption('Comunidad');
    await dialog.getByRole('spinbutton', { name: 'Instagram: publicaciones por semana' }).fill('4');
    const igFormats = dialog.getByRole('group', { name: 'Instagram: formatos preferidos' });
    await igFormats.getByRole('checkbox', { name: 'Reel' }).check();
    await igFormats.getByRole('checkbox', { name: 'Carrusel' }).check();
    await dialog.getByRole('checkbox', { name: 'Usar LinkedIn' }).check();
    await dialog.getByRole('textbox', { name: 'LinkedIn: handle' }).fill('mi-marca');
    await dialog.getByRole('combobox', { name: 'LinkedIn: objetivo' }).selectOption('Autoridad');
    await dialog.getByRole('spinbutton', { name: 'LinkedIn: publicaciones por semana' }).fill('2');
    await dialog
      .getByRole('group', { name: 'LinkedIn: formatos preferidos' })
      .getByRole('checkbox', { name: 'Post' })
      .check();
    await saveBrandKit(page);
    await expect(dialog.getByRole('textbox', { name: 'Instagram: handle' })).toHaveValue(
      '@mi.marca',
    );

    await page.reload();
    await openBrandKit(page);
    const reloaded = brandKitDialog(page);
    await expect(reloaded.getByRole('checkbox', { name: 'Usar Instagram' })).toBeChecked();
    await expect(reloaded.getByRole('checkbox', { name: 'Usar LinkedIn' })).toBeChecked();
    for (const name of ['TikTok', 'YouTube', 'X']) {
      await expect(reloaded.getByRole('checkbox', { name: `Usar ${name}` })).not.toBeChecked();
    }
    await expect(reloaded.getByRole('textbox', { name: 'Instagram: handle' })).toHaveValue(
      '@mi.marca',
    );
    await expect(
      reloaded.getByRole('spinbutton', { name: 'Instagram: publicaciones por semana' }),
    ).toHaveValue('4');
    await expect(reloaded.getByRole('textbox', { name: 'LinkedIn: handle' })).toHaveValue(
      '@mi-marca',
    );
  });

  test('a frequency of 22 is rejected next to the field (US2-6)', async ({ page, request }) => {
    const before = await savedBrandKit(request);
    await openBrandKit(page);
    const dialog = brandKitDialog(page);
    const frequency = dialog.getByRole('spinbutton', {
      name: 'Instagram: publicaciones por semana',
    });
    await frequency.fill('22');
    await dialog.getByRole('button', { name: 'Guardar' }).click();
    await expect(frequency).toHaveAttribute('aria-invalid', 'true');
    expect(await savedBrandKit(request)).toEqual(before);
  });

  test('deactivating and reactivating a network keeps its data (US2-5)', async ({ page }) => {
    await openBrandKit(page);
    await brandKitDialog(page).getByRole('checkbox', { name: 'Usar LinkedIn' }).uncheck();
    await saveBrandKit(page);
    await page.reload();
    await openBrandKit(page);
    const dialog = brandKitDialog(page);
    await expect(dialog.getByRole('checkbox', { name: 'Usar LinkedIn' })).not.toBeChecked();
    await dialog.getByRole('checkbox', { name: 'Usar LinkedIn' }).check();
    await expect(dialog.getByRole('textbox', { name: 'LinkedIn: handle' })).toHaveValue(
      '@mi-marca',
    );
    await expect(
      dialog.getByRole('spinbutton', { name: 'LinkedIn: publicaciones por semana' }),
    ).toHaveValue('2');
  });

  test('every field, data in an inactive network included, reloads identical (SC-002)', async ({
    page,
    request,
  }) => {
    await putBrandKit(request, FULL_KIT);
    await openBrandKit(page);
    const dialog = brandKitDialog(page);
    await expect(dialog.getByRole('textbox', { name: 'Nicho' })).toHaveValue(FULL_KIT.niche);
    await expect(dialog.getByRole('textbox', { name: 'Audiencia' })).toHaveValue(FULL_KIT.audience);
    await expect(dialog.getByRole('textbox', { name: 'Voz y tono' })).toHaveValue(
      FULL_KIT.voice.description,
    );
    for (const [i, v] of FULL_KIT.voice.doExamples.entries()) {
      await expect(dialog.getByRole('textbox', { name: `Ejemplo «sí» ${i + 1}` })).toHaveValue(v);
    }
    for (const [i, v] of FULL_KIT.voice.dontExamples.entries()) {
      await expect(dialog.getByRole('textbox', { name: `Ejemplo «no» ${i + 1}` })).toHaveValue(v);
    }
    for (const [i, v] of FULL_KIT.pillars.entries()) {
      await expect(dialog.getByRole('textbox', { name: `Pilar ${i + 1}` })).toHaveValue(v);
    }
    for (const [i, v] of FULL_KIT.ctas.entries()) {
      await expect(dialog.getByRole('textbox', { name: `CTA ${i + 1}` })).toHaveValue(v);
    }
    await expect(dialog.getByRole('textbox', { name: 'Palabra prohibida 1' })).toHaveValue(
      'milagro',
    );
    await expect(dialog.getByRole('textbox', { name: 'Link 1: dirección' })).toHaveValue(
      'https://ejemplo.com/oferta',
    );
    await expect(dialog.getByRole('textbox', { name: 'Link 1: etiqueta' })).toHaveValue('Oferta');
    await expect(dialog.getByText('Español (principal)')).toBeVisible();
    await expect(dialog.getByRole('checkbox', { name: 'Usar YouTube' })).not.toBeChecked();
    await expect(dialog.getByRole('textbox', { name: 'YouTube: handle' })).toHaveValue(
      '@canal.marca',
    );
    await expect(dialog.getByRole('combobox', { name: 'YouTube: objetivo' })).toHaveValue(
      'authority',
    );
    await expect(
      dialog.getByRole('spinbutton', { name: 'YouTube: publicaciones por semana' }),
    ).toHaveValue('1');
    await expect(
      dialog
        .getByRole('group', { name: 'YouTube: formatos preferidos' })
        .getByRole('checkbox', { name: 'Video' }),
    ).toBeChecked();
  });
});

type Box = { x: number; y: number; width: number; height: number };

test.describe('US3 — saber si la generación está bloqueada y por qué', () => {
  const notice = (page: Page) => page.getByRole('region', { name: 'Generación bloqueada' });
  const brandKitState = (page: Page) =>
    page.evaluate(() =>
      (window as unknown as { __AIHQ__: { brandKitState(): string } }).__AIHQ__.brandKitState(),
    );

  test('"Completar brand kit" opens the form focused on the first missing field (US3-2)', async ({
    page,
    request,
  }) => {
    await putBrandKit(request, { ...FULL_KIT, audience: '' });
    await openOffice(page, { paused: true });
    await expect.poll(() => brandKitState(page)).toBe('incomplete');
    await notice(page).getByRole('button', { name: 'Completar brand kit' }).click();
    await expect(brandKitDialog(page).getByRole('textbox', { name: 'Audiencia' })).toBeFocused();
  });

  test('saving a complete kit hides the notice in under 1 s, without reloading (US3-4, SC-006)', async ({
    page,
    request,
  }) => {
    await putBrandKit(request, { ...FULL_KIT, audience: '' });
    await openOffice(page, { paused: true });
    await notice(page).getByRole('button', { name: 'Completar brand kit' }).click();
    await brandKitDialog(page).getByRole('textbox', { name: 'Audiencia' }).fill(FULL_KIT.audience);
    await saveBrandKit(page);
    await expect(notice(page)).toBeHidden({ timeout: 1000 });
    expect(await brandKitState(page)).toBe('complete');
  });

  test('removing the only pillar brings the notice back (US3-5)', async ({ page, request }) => {
    await putBrandKit(request, { ...FULL_KIT, pillars: ['Recetas rápidas'] });
    await openBrandKit(page);
    await expect(notice(page)).toBeHidden();
    await brandKitDialog(page).getByRole('button', { name: 'Quitar Pilar 1' }).click();
    await saveBrandKit(page);
    await expect(notice(page)).toContainText('Generación bloqueada: completa el brand kit');
    await brandKitDialog(page).getByRole('button', { name: 'Cerrar' }).click();
    await notice(page)
      .getByText(/Qué falta/)
      .click();
    await expect(notice(page).getByText('Pilares de contenido')).toBeVisible();
  });

  test('TikTok half-filled next to a ready Instagram: no notice, TikTok "No disponible", the gate agrees (US3-3, FR-016)', async ({
    page,
    request,
  }) => {
    await putBrandKit(request, {
      ...FULL_KIT,
      networks: {
        ...FULL_KIT.networks,
        tiktok: {
          active: true,
          handle: '@mi.marca',
          objective: 'reach',
          frequency: 3,
          formats: [],
        },
      },
    });
    await openBrandKit(page);
    await expect(notice(page)).toBeHidden();
    await expect(
      brandKitDialog(page).getByRole('group', { name: 'TikTok', exact: true }),
    ).toContainText('No disponible: formatos preferidos');
    const tiktok = await request.post('/api/generation/check', { data: { network: 'tiktok' } });
    expect(tiktok.status()).toBe(409);
    expect(await tiktok.json()).toEqual({
      allowed: false,
      reason: 'network_unavailable',
      missing: ['TikTok: formatos preferidos'],
    });
    const instagram = await request.post('/api/generation/check', {
      data: { network: 'instagram' },
    });
    expect(instagram.status()).toBe(200);
    expect(await instagram.json()).toEqual({ allowed: true });
  });

  test('at 1024 × 600, the expanded notice (5 half-filled networks) with debug mode on covers no office control (FR-032)', async ({
    page,
    request,
  }) => {
    const emptyProfile = {
      active: true,
      handle: '',
      objective: null,
      frequency: null,
      formats: [],
    };
    await putBrandKit(request, {
      ...FULL_KIT,
      pillars: [],
      ctas: [],
      networks: {
        instagram: emptyProfile,
        tiktok: emptyProfile,
        youtube: emptyProfile,
        linkedin: emptyProfile,
        x: emptyProfile,
      },
    });
    await page.setViewportSize({ width: 1024, height: 600 });
    await openOffice(page, { paused: true });
    await page.keyboard.press('1');
    await page.getByRole('switch').click();
    await notice(page)
      .getByText(/Qué falta/)
      .click();
    await expect(notice(page).getByText('X: formatos preferidos')).toBeAttached();
    const box = async (locator: Locator) => {
      const b = await locator.boundingBox();
      expect(b, String(locator)).not.toBeNull();
      return b!;
    };
    const overlap = (a: Box, b: Box) =>
      a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
    const column = await box(page.getByTestId('brand-kit-column'));
    const noticeBox = await box(notice(page));
    for (const control of [
      page.getByRole('region', { name: 'Equipo' }),
      page.getByLabel('Agente seleccionado'),
      page.getByRole('button', { name: 'Recentrar' }),
      page.getByRole('switch'),
      // 004: the board button must stay clear too (FR-028).
      page.getByRole('button', { name: 'Tablero' }),
    ]) {
      const other = await box(control);
      expect(overlap(noticeBox, other), `notice vs ${String(control)}`).toBe(false);
      expect(overlap(column, other), `column vs ${String(control)}`).toBe(false);
    }
  });
});

test.describe('US4 — comprobar qué sabe cada agente de mi marca', () => {
  const contextOf = async (page: Page, key: string, name: string) => {
    // The team card selects the agent wherever the focus is (number keys do not act on a button).
    await page.getByRole('button', { name: new RegExp(`^${key}\\. ${name} —`) }).click();
    await page
      .getByRole('region', { name: 'Agente seleccionado' })
      .getByRole('button', { name: 'Ver contexto' })
      .click();
    const dialog = page.getByRole('dialog', { name: `Contexto de ${name}` });
    const box = dialog.getByRole('textbox', { name: 'Contexto para la IA' });
    await expect(box).toBeVisible();
    return { dialog, text: await box.inputValue() };
  };

  test('Copywriter and Head of Marketing: rule, brand block and their own prompt, in that order (US4-1, US4-2)', async ({
    page,
    request,
  }) => {
    await putBrandKit(request, {
      ...FULL_KIT,
      networks: {
        ...FULL_KIT.networks,
        tiktok: {
          active: true,
          handle: '@mi.marca',
          objective: 'reach',
          frequency: 3,
          formats: [],
        },
      },
    });
    await openOffice(page, { paused: true });
    for (const [key, name] of [
      ['3', 'Copywriter'],
      ['1', 'Head of Marketing'],
    ] as const) {
      const agent = marketingTeam.find((a) => a.name === name)!;
      const { dialog, text } = await contextOf(page, key, name);
      const rule = text.indexOf(ZERO_INVENTION_RULE);
      const open = text.indexOf('<brand_kit>');
      const close = text.indexOf('</brand_kit>');
      const prompt = text.indexOf(cleanSystemPrompt(agent.systemPrompt));
      expect(rule).toBe(0);
      expect(text.split(ZERO_INVENTION_RULE)).toHaveLength(2);
      expect(open).toBeGreaterThan(rule);
      expect(close).toBeGreaterThan(open);
      expect(prompt).toBeGreaterThan(close);
      const block = text.slice(open, close);
      expect(block).toContain('- Instagram (@mi.marca)');
      expect(block).not.toContain('TikTok');
      expect(block).not.toContain('YouTube');
      await dialog.getByRole('button', { name: 'Cerrar' }).click();
      await expect(dialog).toBeHidden();
    }
  });

  test('with an incomplete kit the context shows the blocked reason (US4-3)', async ({
    page,
    request,
  }) => {
    await putBrandKit(request, { ...FULL_KIT, ctas: [] });
    await openOffice(page, { paused: true });
    await page.keyboard.press('3');
    await page
      .getByRole('region', { name: 'Agente seleccionado' })
      .getByRole('button', { name: 'Ver contexto' })
      .click();
    const dialog = page.getByRole('dialog', { name: 'Contexto de Copywriter' });
    await expect(dialog.getByText('Generación bloqueada: completa el brand kit')).toBeVisible();
    await expect(dialog.getByRole('textbox', { name: 'Contexto para la IA' })).toHaveCount(0);
  });
});

test.describe('US5 — exportar e importar mi brand kit', () => {
  test('export, change the niche, import the file: the original kit is back (US5-1, US5-3, FR-029)', async ({
    page,
    request,
  }) => {
    await putBrandKit(request, FULL_KIT);
    await openBrandKit(page);
    const dialog = brandKitDialog(page);
    const downloading = page.waitForEvent('download');
    await dialog.getByRole('button', { name: 'Exportar JSON' }).click();
    const download = await downloading;
    expect(download.suggestedFilename()).toMatch(/^ai-hq-export-\d{4}-\d{2}-\d{2}\.json$/);
    const file = await download.path();

    await dialog.getByRole('textbox', { name: 'Nicho' }).fill('Otro nicho');
    await saveBrandKit(page);

    await dialog.locator('input[type="file"]').setInputFiles(file);
    // 004: the export is v2 with both sections (no tasks yet at this point of the chain).
    await page
      .getByRole('alertdialog', { name: '¿Sustituir el brand kit y todas las tareas (0)?' })
      .getByRole('button', { name: 'Confirmar' })
      .click();
    await expect(dialog.getByText('Brand kit y tareas importados')).toBeVisible();
    await expect(dialog.getByRole('textbox', { name: 'Nicho' })).toHaveValue(FULL_KIT.niche);
    expect(await savedBrandKit(request)).toMatchObject({ state: 'stored', brandKit: FULL_KIT });
  });

  test('an invalid file shows its errors and changes nothing (US5-4)', async ({
    page,
    request,
  }) => {
    const before = await savedBrandKit(request);
    await openBrandKit(page);
    const dialog = brandKitDialog(page);
    await dialog.locator('input[type="file"]').setInputFiles({
      name: 'notas.json',
      mimeType: 'application/json',
      buffer: Buffer.from('esto no es un export'),
    });
    await expect(dialog.getByRole('alert')).toBeVisible();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    expect(await savedBrandKit(request)).toEqual(before);
  });
});
