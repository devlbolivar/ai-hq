import { EMPTY_BRAND_KIT, evaluateCompleteness } from '@ai-hq/domain';
import { describe, expect, it } from 'vitest';
import {
  brandKitShapeSchema,
  completenessSchema,
  issueSchema,
  parseBrandKit,
  storedStateSchema,
} from '../src/brandKit';

describe('brand kit transport', () => {
  it('checks JSON types and exact keys without checking catalogs', () => {
    expect(
      brandKitShapeSchema.safeParse({
        ...EMPTY_BRAND_KIT,
        languages: ['ru'],
        networks: {
          ...EMPTY_BRAND_KIT.networks,
          x: { active: true, handle: '', objective: 'other', frequency: 2.5, formats: ['other'] },
        },
      }).success,
    ).toBe(true);
    expect(
      parseBrandKit({
        ...EMPTY_BRAND_KIT,
        niche: 'a'.repeat(121),
        links: [{ url: 1, label: '', extra: 2, other: 3 }],
        networks: {
          ...EMPTY_BRAND_KIT.networks,
          x: { ...EMPTY_BRAND_KIT.networks.x, frequency: '4' },
          mastodon: {},
        },
        other: true,
      }),
    ).toEqual({
      ok: false,
      issues: [
        { code: 'invalid_shape', path: ['links', 0, 'url'], message: expect.any(String) },
        { code: 'unknown_key', path: ['links', 0, 'extra'], message: expect.any(String) },
        { code: 'unknown_key', path: ['links', 0, 'other'], message: expect.any(String) },
        {
          code: 'invalid_shape',
          path: ['networks', 'x', 'frequency'],
          message: expect.any(String),
        },
        { code: 'unknown_key', path: ['networks', 'mastodon'], message: expect.any(String) },
        { code: 'unknown_key', path: ['other'], message: expect.any(String) },
      ],
    });
    const { x, ...networks } = EMPTY_BRAND_KIT.networks;
    expect(x).toBeDefined();
    expect(brandKitShapeSchema.safeParse({ ...EMPTY_BRAND_KIT, networks }).success).toBe(false);
  });

  it('reports all domain errors in form order at the original indices', () => {
    expect(
      parseBrandKit({
        ...EMPTY_BRAND_KIT,
        niche: 'a'.repeat(121),
        pillars: ['', 'Marca', ' marca '],
        languages: ['ru'],
      }),
    ).toEqual({
      ok: false,
      issues: [
        { code: 'too_long', path: ['niche'], message: expect.any(String) },
        { code: 'duplicate', path: ['pillars', 2], message: expect.any(String) },
        { code: 'unknown_language', path: ['languages', 0], message: expect.any(String) },
      ],
    });
  });

  it('normalizes valid incomplete kits', () => {
    expect(parseBrandKit({ ...EMPTY_BRAND_KIT, niche: ' Café ', ctas: ['', ' Mira '] })).toEqual({
      ok: true,
      brandKit: { ...EMPTY_BRAND_KIT, niche: 'Café', ctas: ['Mira'] },
    });
  });

  it('rejects a noncanonical kit in a stored response', () => {
    const brandKit = { ...EMPTY_BRAND_KIT, niche: ' Café ' };
    const result = storedStateSchema.safeParse({
      state: 'stored',
      brandKit,
      completeness: evaluateCompleteness(brandKit),
      updatedAt: '2026-11-28T01:02:03.000Z',
    });

    expect(result.error?.issues).toEqual([
      {
        code: 'custom',
        path: ['brandKit'],
        message: 'El brand kit debe ser válido y estar normalizado.',
      },
    ]);
  });

  it('validates issues, completeness and stored state', () => {
    const completeness = evaluateCompleteness(EMPTY_BRAND_KIT);
    expect(completenessSchema.parse(completeness)).toEqual(completeness);
    const stored = {
      state: 'stored',
      brandKit: EMPTY_BRAND_KIT,
      completeness,
      updatedAt: '2026-11-28T01:02:03.000Z',
    };
    expect(storedStateSchema.parse(stored)).toEqual(stored);
    expect(storedStateSchema.safeParse({ ...stored, updatedAt: 'ayer' }).success).toBe(false);
    for (const code of [
      'invalid_url',
      'invalid_shape',
      'unknown_key',
      'invalid_json',
      'invalid_format',
      'unknown_version',
      'missing_section',
      'invalid_date',
      'not_canonical',
    ]) {
      const issue = { code, path: ['links', 0], message: 'Error de prueba' };
      expect(issueSchema.parse(issue)).toEqual(issue);
    }
    expect(issueSchema.safeParse({ code: 'otro', path: [], message: 'Error' }).success).toBe(false);
  });
});
