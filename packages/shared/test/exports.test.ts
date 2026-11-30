import { describe, expect, it } from 'vitest';
import * as shared from '../src/index';

const FUNCTIONS = ['parseBrandKit', 'parseExportFile'] as const;
const SCHEMAS = [
  'brandKitShapeSchema',
  'issueSchema',
  'completenessSchema',
  'storedStateSchema',
  'aiHqExportSchema',
  'healthResponseSchema',
  'brandKitResponseSchema',
  'errorResponseSchema',
  'invalidResponseSchema',
  'importResponseSchema',
  'generationCheckRequestSchema',
  'generationCheckResponseSchema',
] as const;

describe('@ai-hq/shared exports (003 contracts/http-api.md)', () => {
  it.each(FUNCTIONS)('exports %s', (name) => {
    expect(typeof (shared as Record<string, unknown>)[name]).toBe('function');
  });

  it.each(SCHEMAS)('exports the Zod schema %s', (name) => {
    const schema = (shared as Record<string, unknown>)[name] as { safeParse?: unknown } | undefined;
    expect(typeof schema?.safeParse).toBe('function');
  });

  it('exports the export envelope constants', () => {
    expect(shared).toMatchObject({
      EXPORT_FORMAT: 'ai-hq-export',
      EXPORT_VERSION: 2,
      IMPORT_MAX_BYTES: 33_554_432,
    });
  });
});

describe('@ai-hq/shared content task exports (004 contracts/http-api.md)', () => {
  it.each(['parseTaskInput', 'parseDraftOutput', 'parseStoredTask'])('exports %s', (name) => {
    expect(typeof (shared as Record<string, unknown>)[name]).toBe('function');
  });

  it.each([
    'taskInputShapeSchema',
    'taskPatchShapeSchema',
    'draftOutputShapeSchema',
    'contentTaskSchema',
    'taskEnvelopeSchema',
    'assignRequestSchema',
    'produceRequestSchema',
    'retryRequestSchema',
    'approveRequestSchema',
    'requestChangesRequestSchema',
    'handoffRequestSchema',
    'rejectRequestSchema',
    'scheduleRequestSchema',
    'unscheduleRequestSchema',
    'publishRequestSchema',
    'deleteTaskQuerySchema',
  ])('exports the Zod schema %s', (name) => {
    const schema = (shared as Record<string, unknown>)[name] as { safeParse?: unknown } | undefined;
    expect(typeof schema?.safeParse).toBe('function');
  });

  it('re-exports the content task module from the index, not through api.ts', async () => {
    const api = await import('../src/api');
    expect('contentTaskSchema' in api).toBe(false);
  });
});
