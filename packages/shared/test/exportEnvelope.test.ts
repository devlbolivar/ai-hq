import { BRAND_LIMITS, EMPTY_BRAND_KIT, LANGUAGES, NETWORKS, NETWORK_FORMATS } from '@ai-hq/domain';
import type { BrandKit } from '@ai-hq/domain';
import { describe, expect, it } from 'vitest';
import {
  aiHqExportSchema,
  EXPORT_FORMAT,
  EXPORT_VERSION,
  IMPORT_MAX_BYTES,
  parseExportFile,
} from '../src/exportEnvelope';

function maximumKit(): BrandKit {
  const sized = (count: number, size: number, prefix: string) =>
    Array.from({ length: count }, (_, index) => (prefix + index).padEnd(size, 'a'));
  const networks = Object.fromEntries(
    NETWORKS.map(({ id, handleMax }) => [
      id,
      {
        active: id === 'instagram',
        handle: '@' + 'a'.repeat(handleMax),
        objective: 'community',
        frequency: BRAND_LIMITS.frequencyMax,
        formats: NETWORK_FORMATS[id],
      },
    ]),
  ) as BrandKit['networks'];
  return {
    niche: 'a'.repeat(BRAND_LIMITS.niche),
    audience: 'a'.repeat(BRAND_LIMITS.audience),
    voice: {
      description: 'a'.repeat(BRAND_LIMITS.voiceDescription),
      doExamples: sized(BRAND_LIMITS.examples, BRAND_LIMITS.example, 'Sí'),
      dontExamples: sized(BRAND_LIMITS.examples, BRAND_LIMITS.example, 'No'),
    },
    pillars: sized(BRAND_LIMITS.pillars, BRAND_LIMITS.pillar, 'Pilar'),
    ctas: sized(BRAND_LIMITS.ctas, BRAND_LIMITS.cta, 'CTA'),
    bannedWords: sized(BRAND_LIMITS.bannedWords, BRAND_LIMITS.bannedWord, 'Prohibida'),
    links: sized(BRAND_LIMITS.links, BRAND_LIMITS.linkUrl, 'https://example.com/').map(
      (url, index) => ({
        url,
        label: String(index).padEnd(BRAND_LIMITS.linkLabel, 'a'),
      }),
    ),
    languages: LANGUAGES.map(({ id }) => id),
    networks,
  };
}

const emptyExport = {
  format: 'ai-hq-export',
  version: 1,
  exportedAt: '2026-11-28T01:02:03.000Z',
  sections: { brandKit: EMPTY_BRAND_KIT },
};

describe('export envelope', () => {
  it.each([
    ['{', 'invalid_json'],
    ['null', 'invalid_format'],
    ['[]', 'invalid_format'],
    [
      JSON.stringify({ ...emptyExport, format: 'other', version: 2, extra: true }),
      'invalid_format',
    ],
    [JSON.stringify({ ...emptyExport, version: 2, extra: true }), 'unknown_version'],
  ])('stops at the first unrecognized layer', (text, code) => {
    expect(parseExportFile(text)).toEqual({
      ok: false,
      issues: [{ code, path: [], message: expect.any(String) }],
    });
  });

  it('aggregates envelope and section issues with absolute brand kit paths', () => {
    const text = JSON.stringify({
      ...emptyExport,
      extra: true,
      exportedAt: '2026-02-30T00:00:00Z',
      sections: {
        agents: [],
        brandKit: { ...EMPTY_BRAND_KIT, links: [{ url: 'ftp://example.com', label: '' }] },
      },
    });
    expect(parseExportFile(text)).toEqual({
      ok: false,
      issues: [
        { code: 'unknown_key', path: ['extra'], message: expect.any(String) },
        { code: 'unknown_key', path: ['sections', 'agents'], message: expect.any(String) },
        { code: 'invalid_date', path: ['exportedAt'], message: expect.any(String) },
        {
          code: 'invalid_url',
          path: ['sections', 'brandKit', 'links', 0, 'url'],
          message: expect.any(String),
        },
      ],
    });
  });

  it('reports a missing brand kit alongside the unknown section', () => {
    expect(parseExportFile(JSON.stringify({ ...emptyExport, sections: { agents: [] } }))).toEqual({
      ok: false,
      issues: [
        { code: 'unknown_key', path: ['sections', 'agents'], message: expect.any(String) },
        { code: 'missing_section', path: ['sections', 'brandKit'], message: expect.any(String) },
      ],
    });
  });

  it.each([{ sections: null }, { sections: [] }, { sections: 'brandKit' }])(
    'reports a missing kit when sections is $sections',
    ({ sections }) => {
      expect(parseExportFile(JSON.stringify({ ...emptyExport, sections }))).toEqual({
        ok: false,
        issues: [
          { code: 'missing_section', path: ['sections', 'brandKit'], message: expect.any(String) },
        ],
      });
    },
  );

  it('normalizes valid imports and requires a strict response envelope', () => {
    const input = {
      ...emptyExport,
      sections: { brandKit: { ...EMPTY_BRAND_KIT, languages: [' es ', ''] } },
    };
    expect(parseExportFile(JSON.stringify(input))).toEqual({
      ok: true,
      export: { ...emptyExport, sections: { brandKit: { ...EMPTY_BRAND_KIT, languages: ['es'] } } },
    });
    expect(aiHqExportSchema.safeParse({ ...emptyExport, extra: true }).success).toBe(false);
    expect(aiHqExportSchema.safeParse({ ...emptyExport, sections: {} }).success).toBe(false);
  });

  it('reports every issue for a malformed list within the byte limit', () => {
    const count = 150_000;
    const text = JSON.stringify({
      ...emptyExport,
      sections: {
        brandKit: { ...EMPTY_BRAND_KIT, pillars: Array.from({ length: count }, () => 0) },
      },
    });
    expect(text.length).toBeLessThan(IMPORT_MAX_BYTES);
    const result = parseExportFile(text);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('Expected an invalid export');
    expect(result.issues).toHaveLength(count);
    expect(result.issues.at(-1)).toMatchObject({
      code: 'invalid_shape',
      path: ['sections', 'brandKit', 'pillars', count - 1],
    });
  });

  it('preserves all fields at the limits including profiles on inactive networks', () => {
    const payload = {
      format: EXPORT_FORMAT,
      version: EXPORT_VERSION,
      exportedAt: emptyExport.exportedAt,
      sections: { brandKit: maximumKit() },
    };
    expect(IMPORT_MAX_BYTES).toBe(1_048_576);
    expect(aiHqExportSchema.parse(payload)).toEqual(payload);
    expect(parseExportFile(JSON.stringify(payload))).toEqual({ ok: true, export: payload });
  });
});
