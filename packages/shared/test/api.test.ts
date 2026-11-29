import { createTask, EMPTY_BRAND_KIT, NETWORKS, evaluateCompleteness } from '@ai-hq/domain';
import { describe, expect, it } from 'vitest';
import {
  aiHqExportSchema,
  taskListResponseSchema,
  transitionRejectedSchema,
  generationBlockedSchema,
  staleRevisionSchema,
  taskLimitSchema,
  invalidTaskSchema,
  invalidTasksSchema,
  invalidRequestSchema,
  generationFailedSchema,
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
    const imported = { imported: ['brandKit'], brandKit: stored };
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

it('validates task responses and strict error bodies', () => {
  const task = createTask(
    {
      title: 'Tarea',
      brief: '',
      platform: 'x',
      format: 'post',
      priority: 'med',
      pillar: '',
      tags: [],
      dueDate: null,
    },
    { now: '2026-11-28T01:02:03.000Z', id: '00000000-0000-4000-8000-000000000001' },
  );
  const current = { task, revision: 1 };
  const cases = [
    [taskListResponseSchema, { tasks: [current] }],
    [
      transitionRejectedSchema,
      { error: 'transition_rejected', code: 'agent_busy', message: 'Ocupado' },
    ],
    [
      generationBlockedSchema,
      {
        error: 'generation_blocked',
        reason: 'brand_kit_missing',
        missing: [],
        message: 'Completa el kit',
      },
    ],
    [staleRevisionSchema, { error: 'stale_revision', current }],
    [taskLimitSchema, { error: 'task_limit', message: 'Límite' }],
    [invalidTaskSchema, { error: 'invalid_task', issues }],
    [invalidTasksSchema, { error: 'invalid_tasks', issues }],
    [invalidRequestSchema, { error: 'invalid_request', issues }],
    [generationFailedSchema, { error: 'generation_failed' }],
    [importResponseSchema, { imported: ['contentTasks'], contentTasks: [current] }],
    [
      importResponseSchema,
      { imported: ['contentTasks', 'brandKit'], brandKit: stored, contentTasks: [] },
    ],
  ] as const;
  for (const [schema, payload] of cases) {
    expect(schema.parse(payload)).toEqual(payload);
    expect(schema.safeParse({ ...payload, extra: true }).success).toBe(false);
  }
  expect(
    transitionRejectedSchema.safeParse({
      error: 'transition_rejected',
      code: 'unknown',
      message: '',
    }).success,
  ).toBe(false);
  expect(
    staleRevisionSchema.safeParse({ error: 'stale_revision', current: { ...current, revision: 0 } })
      .success,
  ).toBe(false);
});
