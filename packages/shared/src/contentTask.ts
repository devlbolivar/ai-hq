import {
  DRAFT_KIND,
  PRIORITIES,
  TASK_STATUSES,
  normalizeTaskInput,
  validateDraftOutput,
  validateStoredTask,
  validateTaskInput,
} from '@ai-hq/domain';
import type { ContentFormat, DraftIssue, TaskIssue } from '@ai-hq/domain';
import { isPublicationUrl } from '@ai-hq/domain/content/task';
import { z } from 'zod';
import { issueSchema, networkIdSchema, shapeIssues } from './brandKit';

const text = z.string();
const textList = z.array(text);
const optionalText = text.nullable();
const publicationUrl = text.refine(isPublicationUrl).nullable();
const status = z.enum(TASK_STATUSES);
const ratio = z.enum(['9:16', '4:5', '1:1', '16:9']);
const revision = z.int().min(1);

export const taskInputShapeSchema = z.strictObject({
  title: text,
  brief: text,
  platform: text,
  format: text,
  pillar: text,
  priority: text,
  dueDate: optionalText,
  tags: textList,
});
export const taskPatchShapeSchema = taskInputShapeSchema
  .partial()
  .extend({ expectedRevision: revision });

function domainIssues(issues: readonly (TaskIssue | DraftIssue)[]) {
  return issues.map((issue) => issueSchema.parse(issue));
}

export function parseTaskInput(input: unknown, ctx: Parameters<typeof validateTaskInput>[1]) {
  const shape = taskInputShapeSchema.safeParse(input);
  if (!shape.success) return { ok: false as const, issues: shapeIssues(shape.error) };
  const issues = domainIssues(validateTaskInput(shape.data, ctx));
  return issues.length
    ? { ok: false as const, issues }
    : { ok: true as const, input: normalizeTaskInput(shape.data) };
}

export const draftOutputShapeSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('text'),
    text,
    hashtags: textList,
    aspectRatio: ratio.nullable(),
  }),
  z.strictObject({ kind: z.literal('thread'), posts: textList, hashtags: textList }),
  z.strictObject({
    kind: z.literal('video'),
    title: text,
    hook: text,
    beats: textList,
    cta: text,
    durationSec: z.int(),
    aspectRatio: ratio,
    caption: text,
    hashtags: textList,
  }),
  z.strictObject({
    kind: z.literal('carousel'),
    slides: z.array(z.strictObject({ title: text, body: text })),
    aspectRatio: ratio,
    caption: text,
    hashtags: textList,
  }),
]);

export const provisionalDraftShapeSchema = z.strictObject({
  content: draftOutputShapeSchema,
  notes: textList,
});

export function parseDraftOutput(format: ContentFormat, input: unknown) {
  const shape = draftOutputShapeSchema.safeParse(input);
  if (!shape.success) return { ok: false as const, issues: shapeIssues(shape.error) };
  const issues = domainIssues(validateDraftOutput(format, shape.data));
  return issues.length ? { ok: false as const, issues } : { ok: true as const, draft: shape.data };
}

export const gateBlockReasonSchema = z.enum([
  'brand_incomplete',
  'network_unavailable',
  'brand_kit_missing',
  'brand_kit_invalid',
]);

const publishedShape = z.strictObject({ at: text, url: optionalText });

export const contentTaskShapeSchema = taskInputShapeSchema.extend({
  id: text,
  platform: networkIdSchema,
  format: z.enum(Object.keys(DRAFT_KIND) as ContentFormat[]),
  priority: z.enum(PRIORITIES),
  status,
  assigneeId: optionalText,
  blocked: z
    .strictObject({
      reason: z.enum([...gateBlockReasonSchema.options, 'imported']),
      missing: textList,
      at: text,
    })
    .nullable(),
  outputs: z.array(
    z.strictObject({
      version: z.int(),
      agentId: text,
      source: z.literal('simulated'),
      basedOn: z.int().nullable(),
      content: draftOutputShapeSchema,
      notes: textList,
      createdAt: text,
      violations: z.array(
        z.strictObject({
          rule: z.enum(['text_length', 'hashtags', 'duration', 'slides', 'posts', 'aspect_ratio']),
          field: text,
          actual: z.union([z.int(), text]),
          limit: z.union([z.int(), text]),
          message: text,
        }),
      ),
    }),
  ),
  approvedVersion: z.int().nullable(),
  feedback: z.array(
    z.strictObject({
      id: text,
      kind: z.enum(['changes_requested', 'rejected']),
      text,
      version: z.int(),
      at: text,
    }),
  ),
  handoffs: z.array(
    z.strictObject({
      id: text,
      fromAgentId: text,
      toAgentId: text,
      note: text,
      fromVersion: z.int(),
      at: text,
    }),
  ),
  schedule: z.strictObject({ date: text, time: optionalText }).nullable(),
  published: publishedShape.nullable(),
  history: z.array(z.strictObject({ from: status.nullable(), to: status, at: text })),
  createdAt: text,
  updatedAt: text,
});

export const contentTaskSchema = contentTaskShapeSchema.extend({
  published: publishedShape.extend({ url: publicationUrl }).nullable(),
});

export function parseStoredTask(
  input: unknown,
  options?: Parameters<typeof validateStoredTask>[1],
) {
  const shape = contentTaskShapeSchema.safeParse(input);
  if (!shape.success) return { ok: false as const, issues: shapeIssues(shape.error) };
  const issues = domainIssues(validateStoredTask(shape.data, options));
  // Keep the original property order for lossless exports and byte accounting.
  return issues.length
    ? { ok: false as const, issues }
    : { ok: true as const, task: input as z.infer<typeof contentTaskSchema> };
}

export const taskEnvelopeSchema = z.strictObject({ task: contentTaskSchema, revision });
export type TaskEnvelope = z.infer<typeof taskEnvelopeSchema>;
export type TaskPatch = z.infer<typeof taskPatchShapeSchema>;

const command = z.strictObject({ expectedRevision: revision });
export const assignRequestSchema = command.extend({ agentId: text });
export const produceRequestSchema = command;
export const retryRequestSchema = command;
export const approveRequestSchema = command.extend({ confirmViolations: z.boolean() });
export const requestChangesRequestSchema = command.extend({ feedback: text });
export const handoffRequestSchema = command.extend({ toAgentId: text, note: text });
export const rejectRequestSchema = command.extend({ reason: text });
export const scheduleRequestSchema = command.extend({ date: text, time: optionalText });
export const unscheduleRequestSchema = command;
export const publishRequestShapeSchema = command.extend({ url: optionalText });
export const publishRequestSchema = publishRequestShapeSchema.extend({ url: publicationUrl });
export const taskCommandSchemas = {
  assign: assignRequestSchema,
  produce: produceRequestSchema,
  retry: retryRequestSchema,
  approve: approveRequestSchema,
  'request-changes': requestChangesRequestSchema,
  handoff: handoffRequestSchema,
  reject: rejectRequestSchema,
  schedule: scheduleRequestSchema,
  unschedule: unscheduleRequestSchema,
  publish: publishRequestSchema,
};

export const deleteTaskQuerySchema = z.strictObject({
  expectedRevision: text.regex(/^\d+$/).transform(Number).pipe(revision),
});
