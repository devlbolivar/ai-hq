import { z } from 'zod';
import { issueSchema, networkIdSchema, storedStateSchema } from './brandKit';

export { storedStateSchema } from './brandKit';
export { aiHqExportSchema } from './exportEnvelope';

export const healthResponseSchema = z.strictObject({ ok: z.literal(true) });

export const brandKitResponseSchema = z.discriminatedUnion('state', [
  z.strictObject({ state: z.literal('missing') }),
  storedStateSchema,
  z.strictObject({ state: z.literal('invalid'), issues: z.array(issueSchema) }),
]);

export const errorResponseSchema = z.strictObject({
  error: z.enum([
    'read_failed',
    'invalid_json',
    'payload_too_large',
    'unsupported_media_type',
    'write_failed',
    'not_found',
  ]),
});

export const invalidResponseSchema = z.strictObject({
  error: z.enum(['invalid_brand_kit', 'invalid_export', 'invalid_request']),
  issues: z.array(issueSchema),
});

export const importResponseSchema = z.strictObject({
  imported: z.tuple([z.literal('brandKit')]),
  state: storedStateSchema,
});

export const generationCheckRequestSchema = z.strictObject({ network: networkIdSchema });

export const generationCheckResponseSchema = z.discriminatedUnion('allowed', [
  z.strictObject({ allowed: z.literal(true) }),
  z.strictObject({
    allowed: z.literal(false),
    reason: z.enum([
      'brand_incomplete',
      'network_unavailable',
      'brand_kit_missing',
      'brand_kit_invalid',
    ]),
    missing: z.array(z.string()),
  }),
]);

export type GenerationGateResult = z.infer<typeof generationCheckResponseSchema>;

export type HealthResponse = z.infer<typeof healthResponseSchema>;
export type BrandKitResponse = z.infer<typeof brandKitResponseSchema>;
export type StoredState = z.infer<typeof storedStateSchema>;
export type ImportResponse = z.infer<typeof importResponseSchema>;

export * from './contentTask';
