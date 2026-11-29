import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { EMPTY_BRAND_KIT, type BrandKit } from '@ai-hq/domain';
import { openOffice } from './hook';

/** A complete brand kit with Instagram ready and data in an inactive network (SC-002). */
export const FULL_KIT: BrandKit = {
  niche: 'Cocina vegana para familias',
  audience: 'Madres y padres con poco tiempo',
  voice: {
    description: 'Cercana y práctica',
    doExamples: ['Hoy cocinamos en 15 minutos', '¡A la mesa!'],
    dontExamples: ['Compra ya', 'Oferta irrepetible'],
  },
  pillars: ['Recetas rápidas', 'Batch cooking', 'Nutrición'],
  ctas: ['Guarda la receta', 'Comparte con tu familia'],
  bannedWords: ['milagro'],
  links: [{ url: 'https://ejemplo.com/oferta', label: 'Oferta' }],
  languages: ['es', 'en'],
  networks: {
    ...EMPTY_BRAND_KIT.networks,
    instagram: {
      active: true,
      handle: '@mi.marca',
      objective: 'community',
      frequency: 4,
      formats: ['reel', 'carousel'],
    },
    youtube: {
      active: false,
      handle: '@canal.marca',
      objective: 'authority',
      frequency: 1,
      formats: ['video'],
    },
  },
};

/** Replaces the saved brand kit through the real API (research R10). */
export async function putBrandKit(request: APIRequestContext, kit: BrandKit): Promise<void> {
  const response = await request.put('/api/brand-kit', { data: kit });
  expect(response.status(), await response.text()).toBe(200);
}

export async function savedBrandKit(request: APIRequestContext): Promise<unknown> {
  return (await request.get('/api/brand-kit')).json();
}

/** Opens the office (paused) and the brand kit form with its fields loaded. */
export async function openBrandKit(page: Page): Promise<void> {
  await openOffice(page, { paused: true });
  await page.getByRole('button', { name: 'Brand kit', exact: true }).click();
  await expect(
    page
      .getByRole('dialog', { name: 'Brand kit', exact: true })
      .getByRole('textbox', { name: 'Nicho' }),
  ).toBeVisible();
}

export function brandKitDialog(page: Page) {
  return page.getByRole('dialog', { name: 'Brand kit', exact: true });
}

export async function saveBrandKit(page: Page): Promise<void> {
  await brandKitDialog(page).getByRole('button', { name: 'Guardar' }).click();
  await expect(brandKitDialog(page).getByText('Brand kit guardado')).toBeVisible();
}

/** Adds an item to a list field and types its value. */
export async function addItem(page: Page, addLabel: string, itemName: string, value: string) {
  const dialog = brandKitDialog(page);
  await dialog.getByRole('button', { name: addLabel }).click();
  await dialog.getByRole('textbox', { name: itemName }).fill(value);
}

/** Replaces the saved brand kit with an "AI HQ export" file through the real API (FR-028). */
export async function importBrandKit(request: APIRequestContext, kit: BrandKit): Promise<void> {
  const file = {
    format: 'ai-hq-export',
    version: 1,
    exportedAt: new Date().toISOString(),
    sections: { brandKit: kit },
  };
  const response = await request.post('/api/import', {
    data: JSON.stringify(file),
    headers: { 'content-type': 'application/json' },
  });
  expect(response.status(), await response.text()).toBe(200);
}

/** An incomplete kit: the office shows the "Generación bloqueada" notice (SC-007). */
export const INCOMPLETE_KIT: BrandKit = { ...EMPTY_BRAND_KIT, niche: 'Cocina vegana' };
