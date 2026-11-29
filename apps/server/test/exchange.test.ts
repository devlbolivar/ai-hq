import { BRAND_LIMITS, EMPTY_BRAND_KIT, LANGUAGES, NETWORKS, NETWORK_FORMATS } from '@ai-hq/domain';
import type { BrandKit } from '@ai-hq/domain';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  aiHqExportSchema,
  errorResponseSchema,
  importResponseSchema,
  invalidResponseSchema,
} from '@ai-hq/shared';
import { createApp } from '../src/app';
import { createBrandKitRepository } from '../src/brandKit/repository';
import { openDatabase } from '../src/db/client';
import { brandKitTable } from '../src/db/schema';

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

const date = new Date(2026, 10, 28, 23, 59, 0);
const clock = () => date;
const exportedAt = date.toISOString();
const envelope = (brandKit: BrandKit) => ({
  format: 'ai-hq-export',
  version: 1,
  exportedAt,
  sections: { brandKit },
});
let db: ReturnType<typeof openDatabase>['db'];
let repository: ReturnType<typeof createBrandKitRepository>;
let app: ReturnType<typeof createApp>;

beforeEach(({ onTestFinished }) => {
  const database = openDatabase(':memory:');
  onTestFinished(database.close);
  db = database.db;
  repository = createBrandKitRepository(db);
  app = createApp({ repository, clock });
});

const getExport = () => app.request('/api/export');
const importFile = (body: string) =>
  app.request('/api/import', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
  });

describe('brand kit exchange', () => {
  it('exports an empty kit if missing and uses the local calendar date in the attachment name', async () => {
    const response = await getExport();
    expect(response.status).toBe(200);
    expect(response.headers.get('content-disposition')).toBe(
      'attachment; filename="ai-hq-export-2026-11-28.json"',
    );
    expect(aiHqExportSchema.parse(await response.json())).toEqual(envelope(EMPTY_BRAND_KIT));
    expect(await repository.read()).toEqual({ state: 'missing' });
  });

  it('rejects export of an invalid row and reports storage read failures', async () => {
    await db.insert(brandKitTable).values({ id: 1, data: '{', updatedAt: exportedAt });
    const invalid = await getExport();
    expect(invalid.status).toBe(409);
    expect(invalidResponseSchema.parse(await invalid.json())).toEqual({
      error: 'invalid_brand_kit',
      issues: [{ code: 'invalid_json', path: [], message: expect.any(String) }],
    });

    const failed = createApp({
      repository: {
        ...repository,
        read: vi.fn().mockRejectedValue(new Error('/private/db.sqlite')),
      },
      clock,
    });
    const response = await failed.request('/api/export');
    expect(response.status).toBe(500);
    expect(errorResponseSchema.parse(await response.json())).toEqual({ error: 'read_failed' });
  });

  it('round trips a maximum kit with values in inactive profiles and accepts incomplete kits', async () => {
    const kit = maximumKit();
    await repository.save(kit, exportedAt);
    const response = await getExport();
    expect(response.status).toBe(200);
    expect(response.headers.get('content-disposition')).toBe(
      'attachment; filename="ai-hq-export-2026-11-28.json"',
    );
    const text = await response.text();
    expect(aiHqExportSchema.parse(JSON.parse(text))).toEqual(envelope(kit));

    const incomplete = await importFile(JSON.stringify(envelope(EMPTY_BRAND_KIT)));
    expect(incomplete.status).toBe(200);
    expect(importResponseSchema.parse(await incomplete.json()).state.completeness.complete).toBe(
      false,
    );
    const restored = await importFile(text);
    expect(restored.status).toBe(200);
    expect(importResponseSchema.parse(await restored.json())).toEqual({
      imported: ['brandKit'],
      state: await repository.read(),
    });
    expect(aiHqExportSchema.parse(await (await getExport()).json())).toEqual(envelope(kit));
  });

  it('reports invalid file diagnostics without modifying the stored kit', async () => {
    const valid = envelope(EMPTY_BRAND_KIT);
    const badKit = { ...EMPTY_BRAND_KIT, niche: 'a'.repeat(121), languages: ['ru'] };
    const kits = { brandKit: badKit };
    const cases = [
      { text: 'not JSON', codes: ['invalid_json'] },
      { value: { ...valid, format: 'other' }, codes: ['invalid_format'] },
      { value: { ...valid, version: 2 }, codes: ['unknown_version'] },
      { value: { ...valid, extra: true }, codes: ['unknown_key'] },
      { value: { ...valid, sections: { agents: [] } }, codes: ['unknown_key', 'missing_section'] },
      { value: { ...valid, sections: kits }, codes: ['too_long', 'unknown_language'] },
      {
        value: { ...valid, extra: true, exportedAt: 'ayer', sections: { ...kits, agents: [] } },
        codes: ['unknown_key', 'unknown_key', 'invalid_date', 'too_long', 'unknown_language'],
      },
    ];
    const original = await repository.save({ ...EMPTY_BRAND_KIT, niche: 'Café' }, exportedAt);
    for (const entry of cases) {
      const result = await importFile(entry.text ?? JSON.stringify(entry.value));
      expect(result.status).toBe(400);
      const body = invalidResponseSchema.parse(await result.json());
      expect(body.error).toBe('invalid_export');
      expect(body.issues.map(({ code }) => code)).toEqual(entry.codes);
      expect(await repository.read()).toEqual(original);
    }
  });

  it('enforces the import size before validation and reports a failed write', async () => {
    const tooLarge = await importFile('é'.repeat(524_289));
    expect(tooLarge.status).toBe(413);
    expect(errorResponseSchema.parse(await tooLarge.json())).toEqual({
      error: 'payload_too_large',
    });
    const original = await repository.save({ ...EMPTY_BRAND_KIT, niche: 'Café' }, exportedAt);
    const save = vi.fn().mockRejectedValue(new Error('/private/db.sqlite'));
    const failed = createApp({ repository: { ...repository, save }, clock });
    const text = JSON.stringify(envelope(EMPTY_BRAND_KIT));
    const response = await failed.request('/api/import', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: text.padEnd(1_048_576, ' '),
    });
    expect(response.status).toBe(500);
    expect(errorResponseSchema.parse(await response.json())).toEqual({ error: 'write_failed' });
    expect(save).toHaveBeenCalledOnce();
    expect(await repository.read()).toEqual(original);
  });
});
