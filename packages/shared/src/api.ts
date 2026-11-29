import { REJECTION_MESSAGES } from '@ai-hq/domain';
import type { RejectionCode } from '@ai-hq/domain';
import { z } from 'zod';
import { issueSchema, networkIdSchema, storedStateSchema } from './brandKit';

import { gateBlockReasonSchema, taskEnvelopeSchema } from './contentTask';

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
  error: z.enum([
    'invalid_brand_kit',
    'invalid_export',
    'invalid_request',
    'invalid_task',
    'invalid_tasks',
  ]),
  issues: z.array(issueSchema),
});

const taskList = z.array(taskEnvelopeSchema);
export const taskListResponseSchema = z.strictObject({ tasks: taskList });

const message = z.string();
export const transitionRejectedSchema = z.strictObject({
  error: z.literal('transition_rejected'),
  code: z.enum(Object.keys(REJECTION_MESSAGES) as RejectionCode[]),
  message,
});
export const generationBlockedSchema = z.strictObject({
  error: z.literal('generation_blocked'),
  reason: gateBlockReasonSchema,
  missing: z.array(z.string()),
  message,
});
export const staleRevisionSchema = z.strictObject({
  error: z.literal('stale_revision'),
  current: taskEnvelopeSchema,
});
export const taskLimitSchema = z.strictObject({ error: z.literal('task_limit'), message });
export const generationFailedSchema = z.strictObject({ error: z.literal('generation_failed') });

const issues = z.array(issueSchema);
export const invalidTaskSchema = z.strictObject({ error: z.literal('invalid_task'), issues });
export const invalidTasksSchema = z.strictObject({ error: z.literal('invalid_tasks'), issues });
export const invalidRequestSchema = z.strictObject({ error: z.literal('invalid_request'), issues });

export const importResponseSchema = z.strictObject({
  imported: z.array(z.enum(['brandKit', 'contentTasks'])),
  brandKit: storedStateSchema.optional(),
  contentTasks: taskList.optional(),
});

export const generationCheckRequestSchema = z.strictObject({ network: networkIdSchema });

export const generationCheckResponseSchema = z.discriminatedUnion('allowed', [
  z.strictObject({ allowed: z.literal(true) }),
  z.strictObject({
    allowed: z.literal(false),
    reason: gateBlockReasonSchema,
    missing: z.array(z.string()),
  }),
]);

export type GenerationGateResult = z.infer<typeof generationCheckResponseSchema>;

export type HealthResponse = z.infer<typeof healthResponseSchema>;
export type BrandKitResponse = z.infer<typeof brandKitResponseSchema>;
export type StoredState = z.infer<typeof storedStateSchema>;
export type ImportResponse = z.infer<typeof importResponseSchema>;

export * from './contentTask';
