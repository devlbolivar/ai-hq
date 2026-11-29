import { NETWORKS, isCanonical, normalizeBrandKit, validateBrandKit } from '@ai-hq/domain';
import type { BrandKit, IssueCode, NetworkId } from '@ai-hq/domain';
import { z } from 'zod';

export const networkIdSchema = z.enum(NETWORKS.map(({ id }) => id));
export const dateTimeSchema = z.iso.datetime({ offset: true });

function networkShape<T extends z.ZodType>(schema: T): Record<NetworkId, T> {
  return Object.fromEntries(NETWORKS.map(({ id }) => [id, schema])) as Record<NetworkId, T>;
}

const textList = z.array(z.string());
const profileShape = z.strictObject({
  active: z.boolean(),
  handle: z.string(),
  objective: z.string().nullable(),
  frequency: z.number().nullable(),
  formats: textList,
});

export const brandKitShapeSchema = z.strictObject({
  niche: z.string(),
  audience: z.string(),
  voice: z.strictObject({ description: z.string(), doExamples: textList, dontExamples: textList }),
  pillars: textList,
  ctas: textList,
  bannedWords: textList,
  links: z.array(z.strictObject({ url: z.string(), label: z.string() })),
  languages: textList,
  networks: z.strictObject(networkShape(profileShape)),
});

const domainIssueCodes = [
  'too_long',
  'too_many',
  'duplicate',
  'invalid_url',
  'invalid_handle',
  'invalid_frequency',
  'format_not_in_network',
  'unknown_language',
  'unknown_objective',
  'contains_zero_invention_rule',
] as const satisfies readonly IssueCode[];

export const issueSchema = z.strictObject({
  path: z.array(z.union([z.string(), z.int().nonnegative()])),
  code: z.enum([
    ...domainIssueCodes,
    'invalid_shape',
    'unknown_key',
    'invalid_json',
    'invalid_format',
    'unknown_version',
    'missing_section',
    'invalid_date',
    'not_canonical',
    'required',
    'unknown_network',
    'unknown_pillar',
    'invalid_priority',
    'invalid_type',
    'invalid_task',
    'invalid_kind',
    'not_normalized',
    'invalid_count',
    'invalid_duration',
    'invalid_ratio',
    'invalid_hashtag',
    'draft_too_large',
    'invalid_title',
    'invalid_note',
    'duplicate_id',
    'unknown_agent',
    'agent_busy',
    'task_too_large',
  ]),
  message: z.string(),
});

export type Issue = z.infer<typeof issueSchema>;
export type TransportIssueCode = Issue['code'];

export function unknownKeyIssue(path: Issue['path'], key: string): Issue {
  return { path: [...path, key], code: 'unknown_key', message: 'Campo desconocido.' };
}

export function shapeIssues(error: z.ZodError): Issue[] {
  return error.issues.flatMap((issue): Issue[] => {
    const path = issue.path.map((part) => (typeof part === 'number' ? part : String(part)));
    if (issue.code === 'unrecognized_keys')
      return issue.keys.map((key) => unknownKeyIssue(path, key));
    return [
      {
        path,
        code: 'invalid_shape',
        message: 'El campo falta o tiene un valor de tipo o formato incorrecto.',
      },
    ];
  });
}

type ValidatedBrandKit = { ok: true; brandKit: BrandKit } | { ok: false; issues: Issue[] };

export function validateBrandKitInput(input: unknown): ValidatedBrandKit {
  const shape = brandKitShapeSchema.safeParse(input);
  if (!shape.success) return { ok: false, issues: shapeIssues(shape.error) };

  // The domain validator accepts the wire strings and checks their catalog membership.
  const brandKit = shape.data as BrandKit;
  const issues = validateBrandKit(brandKit).map((issue) => ({ ...issue, path: [...issue.path] }));
  return issues.length ? { ok: false, issues } : { ok: true, brandKit };
}

export function parseBrandKit(input: unknown): ValidatedBrandKit {
  const validated = validateBrandKitInput(input);
  if (!validated.ok) return validated;
  return { ok: true, brandKit: normalizeBrandKit(validated.brandKit) };
}

const networkStatusSchema = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('inactive') }),
  z.strictObject({ status: z.literal('ready') }),
  z.strictObject({
    status: z.literal('unavailable'),
    missing: z.array(z.enum(['handle', 'objective', 'frequency', 'formats'])),
  }),
]);

export const completenessSchema = z.strictObject({
  brandComplete: z.boolean(),
  missingBrand: z.array(
    z.enum([
      'niche',
      'audience',
      'voice.description',
      'voice.doExamples',
      'voice.dontExamples',
      'pillars',
      'ctas',
      'languages',
    ]),
  ),
  networks: z.strictObject(networkShape(networkStatusSchema)),
  readyNetworks: z.array(networkIdSchema),
  complete: z.boolean(),
});

export const canonicalBrandKitSchema = brandKitShapeSchema.transform((shape, context): BrandKit => {
  const kit = shape as BrandKit;
  if (isCanonical(kit)) return kit;
  context.addIssue({
    code: 'custom',
    message: 'El brand kit debe ser válido y estar normalizado.',
  });
  return z.NEVER;
});

export const storedStateSchema = z.strictObject({
  state: z.literal('stored'),
  brandKit: canonicalBrandKitSchema,
  completeness: completenessSchema,
  updatedAt: dateTimeSchema,
});
