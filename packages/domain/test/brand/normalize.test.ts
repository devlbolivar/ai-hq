import { describe, expect, it } from 'vitest';
import { EMPTY_BRAND_KIT } from '../../src/brand/catalog';
import { isCanonical, normalizeBrandKit, normalizeHandle } from '../../src/brand/normalize';
import type { BrandKit, NetworkProfile } from '../../src/brand/types';
import { validateBrandKit } from '../../src/brand/validate';

const empty = EMPTY_BRAND_KIT;

describe('normalizeHandle', () => {
  it.each([
    ['', ''],
    ['  ', ''],
    ['marca', '@marca'],
    ['@marca', '@marca'],
    ['  @Marca ', '@Marca'],
    ['@@marca', '@@marca'],
  ])('normalizes %j to %j', (raw, expected) => {
    expect(normalizeHandle(raw)).toBe(expected);
  });
});

describe('normalizeBrandKit', () => {
  it('trims, ignores blank rows, keeps order and case, and preserves inactive profiles', () => {
    const profile: NetworkProfile = Object.freeze({
      active: false,
      handle: ' MiMarca ',
      objective: ' community ' as 'community',
      frequency: 4,
      formats: Object.freeze([' reel ' as 'reel', '' as 'post', 'carousel'] as const),
    });
    const draft: BrandKit = Object.freeze({
      niche: ' Café ',
      audience: ' Viajeros ',
      voice: Object.freeze({
        description: ' Clara ',
        doExamples: Object.freeze([' Vamos ', ' ']),
        dontExamples: Object.freeze([' Vete ']),
      }),
      pillars: Object.freeze([' Tueste ', '', ' Origen ']),
      ctas: Object.freeze([' Prueba ']),
      bannedWords: Object.freeze([' Nunca ', ' ']),
      links: Object.freeze([
        Object.freeze({ url: ' HTTPS://Ejemplo.com/Oferta ', label: ' Guía ' }),
        Object.freeze({ url: ' ', label: ' ' }),
        Object.freeze({ url: ' https://ejemplo.com/otra ', label: ' ' }),
      ]),
      languages: Object.freeze([' en ' as 'en', '' as 'es', 'es'] as const),
      networks: Object.freeze({ ...empty.networks, instagram: profile }),
    });
    expect(validateBrandKit(draft)).toEqual([]);
    const normalized = normalizeBrandKit(draft);
    expect(normalized).toEqual({
      niche: 'Café',
      audience: 'Viajeros',
      voice: { description: 'Clara', doExamples: ['Vamos'], dontExamples: ['Vete'] },
      pillars: ['Tueste', 'Origen'],
      ctas: ['Prueba'],
      bannedWords: ['Nunca'],
      links: [
        { url: 'HTTPS://Ejemplo.com/Oferta', label: 'Guía' },
        { url: 'https://ejemplo.com/otra', label: '' },
      ],
      languages: ['en', 'es'],
      networks: {
        ...empty.networks,
        instagram: {
          active: false,
          handle: '@MiMarca',
          objective: 'community',
          frequency: 4,
          formats: ['reel', 'carousel'],
        },
      },
    });
    expect(normalizeBrandKit(normalized)).toEqual(normalized);
    expect(isCanonical(normalized)).toBe(true);
    expect(isCanonical(draft)).toBe(false);
  });

  it('keeps a link with a label and no address', () => {
    expect(normalizeBrandKit({ ...empty, links: [{ url: ' ', label: ' Tienda ' }] }).links).toEqual(
      [{ url: '', label: 'Tienda' }],
    );
  });
});

describe('isCanonical', () => {
  it('accepts empty or partial normalized kits regardless of object key order', () => {
    expect(isCanonical(empty)).toBe(true);
    expect(
      isCanonical({ ...empty, voice: { dontExamples: ['No'], description: '', doExamples: [] } }),
    ).toBe(true);
  });

  it.each([
    { ...empty, niche: ' Café ' },
    { ...empty, niche: 'x'.repeat(121) },
    { ...empty, pillars: [''] },
    { ...empty, networks: { ...empty.networks, x: { ...empty.networks.x, handle: 'marca' } } },
    { ...empty, links: [{ url: 'https://a.es', label: ' ' }] },
  ])('rejects invalid or unnormalized kits', (kit) => {
    expect(isCanonical(kit)).toBe(false);
  });
});
