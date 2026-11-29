import { z } from 'zod';
import {
  canonicalBrandKitSchema,
  dateTimeSchema,
  parseBrandKit,
  unknownKeyIssue,
} from './brandKit';
import type { Issue } from './brandKit';

export const EXPORT_FORMAT = 'ai-hq-export';
export const EXPORT_VERSION = 1;
export const IMPORT_MAX_BYTES = 1_048_576;

export const aiHqExportSchema = z.strictObject({
  format: z.literal(EXPORT_FORMAT),
  version: z.literal(EXPORT_VERSION),
  exportedAt: dateTimeSchema,
  sections: z.strictObject({ brandKit: canonicalBrandKitSchema }),
});

export type AiHqExport = z.infer<typeof aiHqExportSchema>;
type ExportFailure = { ok: false; issues: Issue[] };

function fail(code: Issue['code'], message: string): ExportFailure {
  return { ok: false, issues: [{ code, path: [], message }] };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseExportFile(text: string): { ok: true; export: AiHqExport } | ExportFailure {
  let input: unknown;
  try {
    input = JSON.parse(text);
  } catch {
    return fail('invalid_json', 'El archivo no contiene JSON válido.');
  }
  if (!isObject(input) || input.format !== EXPORT_FORMAT) {
    return fail('invalid_format', 'El archivo no es una exportación de AI HQ.');
  }
  if (input.version !== EXPORT_VERSION) {
    return fail('unknown_version', 'La versión del archivo no es compatible.');
  }

  const issues = Object.keys(input)
    .filter((key) => !Object.hasOwn(aiHqExportSchema.shape, key))
    .map((key) => unknownKeyIssue([], key));
  const sections = isObject(input.sections) ? input.sections : {};
  for (const key of Object.keys(sections)) {
    if (key !== 'brandKit') issues.push(unknownKeyIssue(['sections'], key));
  }
  const exportedAt = dateTimeSchema.safeParse(input.exportedAt);
  if (!exportedAt.success) {
    issues.push({
      path: ['exportedAt'],
      code: 'invalid_date',
      message: 'La fecha de exportación debe estar en formato ISO 8601.',
    });
  }
  if (!Object.hasOwn(sections, 'brandKit')) {
    issues.push({
      path: ['sections', 'brandKit'],
      code: 'missing_section',
      message: 'Falta la sección del brand kit.',
    });
    return { ok: false, issues };
  }

  const kit = parseBrandKit(sections.brandKit);
  if (!kit.ok) {
    for (const issue of kit.issues) {
      issues.push({ ...issue, path: ['sections', 'brandKit', ...issue.path] });
    }
    return { ok: false, issues };
  }
  if (!exportedAt.success || issues.length > 0) return { ok: false, issues };

  return {
    ok: true,
    export: {
      format: EXPORT_FORMAT,
      version: EXPORT_VERSION,
      exportedAt: exportedAt.data,
      sections: { brandKit: kit.brandKit },
    },
  };
}
