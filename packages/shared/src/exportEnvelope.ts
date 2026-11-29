import { marketingTeam, TASK_LIMITS } from '@ai-hq/domain';
import { z } from 'zod';
import {
  canonicalBrandKitSchema,
  dateTimeSchema,
  parseBrandKit,
  unknownKeyIssue,
} from './brandKit';
import type { Issue } from './brandKit';
import { contentTaskSchema, parseStoredTask } from './contentTask';

export const EXPORT_FORMAT = 'ai-hq-export';
export const EXPORT_VERSION = 2;
export const IMPORT_MAX_BYTES = 33_554_432;

const taskEntrySchema = z.strictObject({ task: contentTaskSchema });
const sectionsSchema = z.strictObject({
  brandKit: canonicalBrandKitSchema.optional(),
  contentTasks: z.array(taskEntrySchema).max(TASK_LIMITS.tasks).optional(),
});

export const aiHqExportSchema = z.strictObject({
  format: z.literal(EXPORT_FORMAT),
  version: z.literal(EXPORT_VERSION),
  exportedAt: dateTimeSchema,
  sections: sectionsSchema.refine(
    ({ brandKit, contentTasks }) => brandKit !== undefined || contentTasks !== undefined,
  ),
});

export type AiHqExport = z.infer<typeof aiHqExportSchema>;
type LegacyExport = Omit<AiHqExport, 'version' | 'sections'> & {
  version: 1;
  sections: { brandKit: NonNullable<AiHqExport['sections']['brandKit']> };
};
type ExportFailure = { ok: false; issues: Issue[] };

function fail(code: Issue['code'], message: string): ExportFailure {
  return { ok: false, issues: [{ code, path: [], message }] };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const taskListPath = ['sections', 'contentTasks'];
const knownAgents = new Set(marketingTeam.map(({ id }) => id));

function parseTasks(input: unknown, issues: Issue[]) {
  const entries = z.array(z.unknown()).safeParse(input);
  if (!entries.success) {
    issues.push({
      path: taskListPath,
      code: 'invalid_shape',
      message: 'La sección debe ser una lista.',
    });
    return [];
  }
  if (entries.data.length > TASK_LIMITS.tasks) {
    issues.push({
      path: taskListPath,
      code: 'too_many',
      message: 'El archivo admite hasta 200 tareas.',
    });
  }

  const ids = new Set<string>();
  const busy = new Set<string>();
  const tasks: z.infer<typeof taskEntrySchema>[] = [];
  for (const [i, entry] of entries.data.entries()) {
    const path = [...taskListPath, i];
    if (!isObject(entry)) {
      issues.push({ path, code: 'invalid_shape', message: 'La entrada debe ser un objeto.' });
      continue;
    }
    for (const key of Object.keys(entry)) {
      if (key !== 'task') issues.push(unknownKeyIssue(path, key));
    }
    const taskPath = [...path, 'task'];
    const add = (code: Issue['code'], tail: Issue['path'], message: string) =>
      issues.push({ code, path: [...taskPath, ...tail], message });
    const parsed = parseStoredTask(entry.task);
    if (!parsed.ok) {
      for (const issue of parsed.issues) add(issue.code, issue.path, issue.message);
    }
    const shapedTask = parsed.ok ? parsed.task : contentTaskSchema.safeParse(entry.task).data;
    if (!shapedTask) continue;
    const { id, assigneeId, status, outputs, handoffs } = shapedTask;
    if (ids.has(id)) add('duplicate_id', ['id'], 'El identificador está repetido.');
    ids.add(id);
    const checkAgent = (agent: string, tail: Issue['path']) => {
      if (!knownAgents.has(agent)) add('unknown_agent', tail, 'El agente no pertenece al equipo.');
    };
    if (assigneeId !== null) {
      checkAgent(assigneeId, ['assigneeId']);
      if (status === 'drafting') {
        if (busy.has(assigneeId))
          add('agent_busy', ['assigneeId'], 'El agente ya está redactando otra tarea.');
        busy.add(assigneeId);
      }
    }
    outputs.forEach(({ agentId }, j) => checkAgent(agentId, ['outputs', j, 'agentId']));
    handoffs.forEach(({ fromAgentId, toAgentId }, j) => {
      checkAgent(fromAgentId, ['handoffs', j, 'fromAgentId']);
      checkAgent(toAgentId, ['handoffs', j, 'toAgentId']);
    });

    if (parsed.ok) tasks.push({ task: parsed.task });
  }
  return tasks;
}

export function parseExportFile(
  text: string,
): { ok: true; export: AiHqExport | LegacyExport } | ExportFailure {
  let input: unknown;
  try {
    input = JSON.parse(text);
  } catch {
    return fail('invalid_json', 'El archivo no contiene JSON válido.');
  }
  if (!isObject(input) || input.format !== EXPORT_FORMAT) {
    return fail('invalid_format', 'El archivo no es una exportación de AI HQ.');
  }
  const { version } = input;
  if (version !== 1 && version !== EXPORT_VERSION) {
    return fail('unknown_version', 'La versión del archivo no es compatible.');
  }

  const issues = Object.keys(input)
    .filter((key) => !Object.hasOwn(aiHqExportSchema.shape, key))
    .map((key) => unknownKeyIssue([], key));
  const sections = isObject(input.sections) ? input.sections : {};
  const sectionKeys = Object.keys(sections);
  for (const key of sectionKeys) {
    if (key !== 'brandKit' && !(version === 2 && key === 'contentTasks'))
      issues.push(unknownKeyIssue(['sections'], key));
  }
  const exportedAt = dateTimeSchema.safeParse(input.exportedAt);
  if (!exportedAt.success) {
    issues.push({
      path: ['exportedAt'],
      code: 'invalid_date',
      message: 'La fecha de exportación debe estar en formato ISO 8601.',
    });
  }

  const parsed: AiHqExport['sections'] = {};
  // Preserve the order of the supplied sections for the import response.
  for (const key of sectionKeys) {
    if (key === 'brandKit') {
      const kit = parseBrandKit(sections.brandKit);
      if (kit.ok) parsed.brandKit = kit.brandKit;
      else
        for (const issue of kit.issues)
          issues.push({ ...issue, path: ['sections', 'brandKit', ...issue.path] });
    }
    if (version === 2 && key === 'contentTasks')
      parsed.contentTasks = parseTasks(sections.contentTasks, issues);
  }
  if (version === 1 && !Object.hasOwn(sections, 'brandKit')) {
    issues.push({
      path: ['sections', 'brandKit'],
      code: 'missing_section',
      message: 'Falta la sección del brand kit.',
    });
  }
  if (
    version === 2 &&
    !Object.hasOwn(sections, 'brandKit') &&
    !Object.hasOwn(sections, 'contentTasks')
  ) {
    issues.push({
      path: ['sections'],
      code: 'missing_section',
      message: 'Falta una sección de importación.',
    });
  }
  if (!exportedAt.success || issues.length) return { ok: false, issues };

  const base = { format: EXPORT_FORMAT, exportedAt: exportedAt.data } as const;
  if (version === 1 && parsed.brandKit)
    return { ok: true, export: { ...base, version, sections: { brandKit: parsed.brandKit } } };
  return { ok: true, export: { ...base, version: EXPORT_VERSION, sections: parsed } };
}
