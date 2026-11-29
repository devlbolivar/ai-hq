import { EMPTY_BRAND_KIT, evaluateCompleteness, type BrandKit } from '@ai-hq/domain';

/** A complete, canonical brand kit with Instagram ready (US1-2, US2-2). */
export const COMPLETE_KIT: BrandKit = {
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
  links: [{ url: 'https://ejemplo.com', label: 'Web' }],
  languages: ['es'],
  networks: {
    ...EMPTY_BRAND_KIT.networks,
    instagram: {
      active: true,
      handle: '@mi.marca',
      objective: 'community',
      frequency: 4,
      formats: ['reel', 'carousel'],
    },
  },
};

export const INCOMPLETE_KIT: BrandKit = { ...EMPTY_BRAND_KIT, niche: 'Cocina vegana' };

export const UPDATED_AT = '2026-11-28T10:00:00.000Z';

export function storedState(kit: BrandKit, updatedAt = UPDATED_AT) {
  return {
    state: 'stored' as const,
    brandKit: kit,
    completeness: evaluateCompleteness(kit),
    updatedAt,
  };
}
