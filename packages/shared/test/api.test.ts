import { EMPTY_BRAND_KIT, NETWORKS, evaluateCompleteness } from '@ai-hq/domain';
import { describe, expect, it } from 'vitest';
import {
  aiHqExportSchema,
  brandKitResponseSchema,
  errorResponseSchema,
  generationCheckRequestSchema,
  generationCheckResponseSchema,
  healthResponseSchema,
  importResponseSchema,
  invalidResponseSchema,
  storedStateSchema,
} from '../src/api';

const issues = [{ path: [], code: 'invalid_json', message: 'El JSON no es válido.' }];
const stored = {
  state: 'stored',
  brandKit: EMPTY_BRAND_KIT,
  completeness: evaluateCompleteness(EMPTY_BRAND_KIT),
  updatedAt: '2026-11-28T01:02:03Z',
};

describe('HTTP contracts', () => {
  it('accepts exactly one network from the domain catalog on generation requests', () => {
    for (const { id } of NETWORKS)
      expect(generationCheckRequestSchema.parse({ network: id })).toEqual({ network: id });
    expect(generationCheckRequestSchema.safeParse({ network: 'other' }).success).toBe(false);
    expect(generationCheckRequestSchema.safeParse({ network: 'x', extra: true }).success).toBe(
      false,
    );
  });

  it('validates health, the three read states and the exchange responses', () => {
    expect(healthResponseSchema.parse({ ok: true })).toEqual({ ok: true });
    const invalid = { state: 'invalid', issues };
    expect(brandKitResponseSchema.parse({ state: 'missing' })).toEqual({ state: 'missing' });
    expect(brandKitResponseSchema.parse(invalid)).toEqual(invalid);
    expect(brandKitResponseSchema.parse(stored)).toEqual(stored);
    expect(storedStateSchema.parse(stored)).toEqual(stored);
    const imported = { imported: ['brandKit'], state: stored };
    expect(importResponseSchema.parse(imported)).toEqual(imported);
    expect(importResponseSchema.safeParse({ ...imported, imported: ['agents'] }).success).toBe(
      false,
    );
    const exported = {
      format: 'ai-hq-export',
      version: 2,
      exportedAt: stored.updatedAt,
      sections: { brandKit: EMPTY_BRAND_KIT },
    };
    expect(aiHqExportSchema.parse(exported)).toEqual(exported);
  });

  it('enforces the matrix of codes and error bodies', () => {
    for (const error of [
      'read_failed',
      'invalid_json',
      'payload_too_large',
      'write_failed',
      'not_found',
    ]) {
      expect(errorResponseSchema.parse({ error })).toEqual({ error });
      expect(errorResponseSchema.safeParse({ error, issues }).success).toBe(false);
    }
    for (const error of ['invalid_brand_kit', 'invalid_export', 'invalid_request']) {
      expect(invalidResponseSchema.parse({ error, issues })).toEqual({ error, issues });
      expect(invalidResponseSchema.safeParse({ error }).success).toBe(false);
    }
    expect(errorResponseSchema.safeParse({ error: 'internal_error' }).success).toBe(false);
  });

  it('discriminates between allowed generation and the four block reasons', () => {
    expect(generationCheckResponseSchema.parse({ allowed: true })).toEqual({ allowed: true });
    for (const reason of [
      'brand_incomplete',
      'network_unavailable',
      'brand_kit_missing',
      'brand_kit_invalid',
    ]) {
      const blocked = { allowed: false, reason, missing: ['Nicho'] };
      expect(generationCheckResponseSchema.parse(blocked)).toEqual(blocked);
    }
    expect(
      generationCheckResponseSchema.safeParse({ allowed: false, reason: 'unknown', missing: [] })
        .success,
    ).toBe(false);
    expect(
      generationCheckResponseSchema.safeParse({ allowed: false, reason: 'brand_incomplete' })
        .success,
    ).toBe(false);
    expect(generationCheckResponseSchema.safeParse({ allowed: true, missing: [] }).success).toBe(
      false,
    );
  });
});
