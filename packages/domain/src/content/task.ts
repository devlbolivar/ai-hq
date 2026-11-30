import { marketingTeam } from '../agents/seed';
import { BRAND_LIMITS, NETWORK_FORMATS } from '../brand/catalog';
import type { IssuePath, NetworkId } from '../brand/types';
import { PRIORITIES, TASK_LIMITS as limits, TASK_STATUSES, VERSION_RESERVE_BYTES } from './catalog';
import { isRecord, validateDraftNotes, validatePlatformDraft } from './draft';
import { taskByteSize } from './text';
import type {
  ContentTask,
  NormalizedTaskInput,
  Rejection,
  TaskInput,
  TaskIssue,
  TaskStatus,
} from './types';

export const taskRejectionMessages = {
  not_editable: 'Esta tarea no se puede editar en su estado actual',
  task_too_large: 'La tarea ha alcanzado su tamaño máximo: apruébala o recházala',
} as const;

export const TASK_TRANSITIONS: Readonly<Record<TaskStatus, readonly TaskStatus[]>> = {
  idea: ['brief'],
  brief: ['idea', 'drafting'],
  drafting: ['review'],
  review: ['approved', 'drafting', 'rejected'],
  approved: ['scheduled', 'published'],
  scheduled: ['approved', 'published'],
  published: [],
  rejected: [],
};

export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8));
  if (year === 0 || month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return day <= (month === 2 ? (leap ? 29 : 28) : [4, 6, 9, 11].includes(month) ? 30 : 31);
}

export function isClockTime(value: string): boolean {
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/u.test(value);
}

function isUtcInstant(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const parts = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}):[0-5]\d(?:\.\d+)?Z$/u.exec(value);
  return parts !== null && isCalendarDate(parts[1]!) && isClockTime(parts[2]!);
}

const ipv4 = /^(?:\d{1,3}\.){3}\d{1,3}$/u;
const hostLabel = /^[\p{L}\p{N}](?:[\p{L}\p{M}\p{N}-]*[\p{L}\p{M}\p{N}])?$/u;

function isIpv6(address: string): boolean {
  const normalized = address.replace(
    /(^|:)((?:\d{1,3}\.){3}\d{1,3})$/u,
    (match, prefix: string, tail: string) => {
      const valid = tail
        .split('.')
        .every((part) => (part === '0' || !part.startsWith('0')) && Number(part) <= 255);
      return valid ? prefix + '0:0' : match;
    },
  );
  const sides = normalized.split('::');
  if (sides.length > 2) return false;
  const groups = sides.flatMap((side) => (side ? side.split(':') : []));
  return (
    groups.every((group) => /^[a-f\d]{1,4}$/iu.test(group)) &&
    (sides.length === 2 ? groups.length < 8 : groups.length === 8)
  );
}

export function isPublicationUrl(value: string): boolean {
  if (value.length > limits.url || /[\s\\\u0000-\u001f\u007f]/u.test(value)) return false;
  const authority = /^https?:\/\/([^/?#]+)/iu.exec(value)?.[1];
  if (!authority) return false;
  const hostAndPort = authority.slice(authority.lastIndexOf('@') + 1);
  const match = /^(\[[\da-f:.]+\]|[^:[\]]+)(?::(\d*))?$/iu.exec(hostAndPort);
  if (!match?.[1] || Number(match[2] ?? 0) > 65_535) return false;
  const host = match[1];
  if (host.startsWith('[')) return isIpv6(host.slice(1, -1));
  const hostname = host.replace(/\.$/u, '');
  if (ipv4.test(hostname)) return hostname.split('.').every((part) => Number(part) <= 255);
  return hostname.split('.').every((label) => hostLabel.test(label));
}

export function findMarketingAgent(id: string) {
  return marketingTeam.find((agent) => agent.id === id);
}

function isNetwork(value: string): value is NetworkId {
  return Object.hasOwn(NETWORK_FORMATS, value);
}

function isStatus(value: unknown): value is TaskStatus {
  return TASK_STATUSES.some((status) => value === status);
}

function isBriefComplete({ brief, pillar }: Pick<ContentTask, 'brief' | 'pillar'>): boolean {
  return Boolean(brief && pillar);
}

function initialStatus(input: Pick<ContentTask, 'brief' | 'pillar'>): 'idea' | 'brief' {
  return isBriefComplete(input) ? 'brief' : 'idea';
}

export function validateTaskInput(
  input: TaskInput,
  ctx: { pillars: readonly string[]; previousPillar?: string },
): TaskIssue[] {
  const issues: TaskIssue[] = [];
  const add = (path: IssuePath, code: string, message: string) =>
    issues.push({ path, code, message });
  const checkLength = (path: IssuePath, value: string, max: number) => {
    if (value.length > max) add(path, 'too_long', `El máximo es de ${max} caracteres.`);
  };
  const { title, brief, platform, format, pillar, priority } = normalizeTaskInput(input);
  if (!title) add(['title'], 'required', 'Escribe un título.');
  checkLength(['title'], title, limits.title);
  if (!isNetwork(platform)) add(['platform'], 'unknown_network', 'Elige una red del catálogo.');
  else if (!NETWORK_FORMATS[platform].includes(format)) {
    add(['format'], 'format_not_in_network', 'El formato no está disponible en esta red.');
  }
  checkLength(['brief'], brief, limits.brief);
  checkLength(['pillar'], pillar, BRAND_LIMITS.pillar);
  if (pillar && !ctx.pillars.includes(pillar) && pillar !== ctx.previousPillar) {
    add(['pillar'], 'unknown_pillar', 'Elige un pilar del brand kit.');
  }
  if (!PRIORITIES.includes(priority))
    add(['priority'], 'invalid_priority', 'Elige una prioridad válida.');
  const date = input.dueDate?.trim();
  if (date !== undefined && !isCalendarDate(date))
    add(['dueDate'], 'invalid_date', 'Introduce una fecha válida.');

  const tags = input.tags.map((tag) => tag.trim());
  if (tags.filter(Boolean).length > limits.tags)
    add(['tags'], 'too_many', `El máximo es de ${limits.tags} etiquetas.`);
  const seen = new Set<string>();
  tags.forEach((tag, index) => {
    if (!tag) return;
    checkLength(['tags', index], tag, limits.tag);
    const key = tag.toLowerCase();
    if (seen.has(key)) add(['tags', index], 'duplicate', 'La etiqueta está repetida.');
    seen.add(key);
  });
  return issues;
}

export function normalizeTaskInput(input: TaskInput): NormalizedTaskInput {
  return {
    title: input.title.trim(),
    brief: input.brief.trim(),
    platform: input.platform.trim() as NormalizedTaskInput['platform'],
    format: input.format.trim() as NormalizedTaskInput['format'],
    pillar: input.pillar.trim(),
    priority: (input.priority.trim() || 'med') as NormalizedTaskInput['priority'],
    dueDate: input.dueDate?.trim() ?? null,
    tags: input.tags.map((tag) => tag.trim()).filter(Boolean),
  };
}

export function createTask(
  input: NormalizedTaskInput,
  { id, now }: { id: string; now: string },
): ContentTask {
  const status = initialStatus(input);
  return {
    ...input,
    id,
    status,
    assigneeId: null,
    blocked: null,
    outputs: [],
    approvedVersion: null,
    feedback: [],
    handoffs: [],
    schedule: null,
    published: null,
    history: [{ from: null, to: status, at: now }],
    createdAt: now,
    updatedAt: now,
  };
}

export function updateTask(
  task: ContentTask,
  patch: Partial<ContentTask>,
  now: string,
): ContentTask {
  const status = patch.status ?? task.status;
  const history =
    status === task.status
      ? task.history
      : [...task.history, { from: task.status, to: status, at: now }];
  return { ...task, ...patch, status, history, updatedAt: now };
}

export function editTask(
  task: ContentTask,
  patch: Partial<NormalizedTaskInput>,
  { now }: { now: string },
): { ok: true; task: ContentTask } | { ok: false; rejection: Rejection } {
  const editable = task.status === 'idea' || task.status === 'brief';
  const dataFields = ['title', 'brief', 'platform', 'format', 'pillar'] as const;
  if (
    task.status === 'published' ||
    task.status === 'rejected' ||
    (!editable && dataFields.some((field) => Object.hasOwn(patch, field)))
  ) {
    return {
      ok: false,
      rejection: { code: 'not_editable', message: taskRejectionMessages.not_editable },
    };
  }
  const status = editable ? initialStatus({ ...task, ...patch }) : task.status;
  const result = updateTask(task, { ...patch, status }, now);
  if (taskByteSize(result) > limits.taskBytes) {
    return {
      ok: false,
      rejection: { code: 'task_too_large', message: taskRejectionMessages.task_too_large },
    };
  }
  return { ok: true, task: result };
}

export function hasApprovedStatus(status: TaskStatus): boolean {
  return status === 'approved' || status === 'scheduled' || status === 'published';
}

const blockingReasons = [
  'brand_incomplete',
  'network_unavailable',
  'brand_kit_missing',
  'brand_kit_invalid',
  'imported',
];
const violationRules = ['text_length', 'hashtags', 'duration', 'slides', 'posts', 'aspect_ratio'];
const uuidV4 = /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/iu;

function isCanonicalText(value: unknown, max = Infinity): value is string {
  return typeof value === 'string' && value === value.trim() && value.length <= max;
}

function isVersion(value: unknown, count: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= count;
}

function isAgent(value: unknown): value is string {
  return typeof value === 'string' && findMarketingAgent(value) !== undefined;
}

function isMeasurement(value: unknown): boolean {
  return (
    (typeof value === 'string' && value.trim().length > 0) ||
    (typeof value === 'number' && Number.isInteger(value) && value >= 0)
  );
}

function isViolation(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.rule === 'string' &&
    violationRules.includes(value.rule) &&
    isCanonicalText(value.field) &&
    value.field.length > 0 &&
    isMeasurement(value.actual) &&
    isMeasurement(value.limit) &&
    isCanonicalText(value.message) &&
    value.message.length > 0
  );
}

type ReportInvalid = (path: IssuePath, message: string) => void;

const storedTextFields = ['title', 'brief', 'platform', 'format', 'pillar', 'priority'] as const;

// HTTP and import validate the strict document shape first. Keep these guards for direct calls.
function checkStoredShape(value: Record<string, unknown>, invalid: ReportInvalid): void {
  for (const field of storedTextFields) {
    if (typeof value[field] !== 'string') invalid([field], 'Debe ser texto.');
  }
  for (const field of ['tags', 'outputs', 'history', 'feedback', 'handoffs'] as const) {
    if (!Array.isArray(value[field])) invalid([field], 'Debe ser una lista.');
  }
  if (value.dueDate !== null && typeof value.dueDate !== 'string')
    invalid(['dueDate'], 'Debe ser una fecha o null.');
  if (!isStatus(value.status)) invalid(['status'], 'El estado no es válido.');
  if (Array.isArray(value.tags) && !value.tags.every((tag: unknown) => typeof tag === 'string')) {
    invalid(['tags'], 'Las etiquetas deben ser texto.');
  }
}

// A worst-case rejection adds 6 JSON bytes per UTF-16 code unit in the reason, 119 bytes
// for the feedback entry (UUID, timestamps, two-digit version and comma), 68 for the
// history entry and status change, and up to 4 for normalizing updatedAt. Approval fits
// in the same margin: it adds only the history entry, status and approvedVersion changes.
const REVIEW_RESERVE_BYTES = limits.note * 6 + 119 + 68 + 4;

function exceedsImportBudget(task: ContentTask, size: number): boolean {
  if (task.status === 'review') return size + REVIEW_RESERVE_BYTES > limits.taskBytes;
  if (task.status === 'drafting') {
    // Import replaces the old block. The version reserve already includes the new block.
    return taskByteSize({ ...task, blocked: null }) + VERSION_RESERVE_BYTES > limits.taskBytes;
  }
  return false;
}

export function validateStoredTask(value: unknown, { forImport = false } = {}): TaskIssue[] {
  if (!isRecord(value))
    return [{ path: [], code: 'invalid_type', message: 'La tarea debe ser un objeto.' }];
  const issues: TaskIssue[] = [];
  const invalid: ReportInvalid = (path, message) => {
    issues.push({ path, code: 'invalid_task', message });
  };

  checkStoredShape(value, invalid);
  if (issues.length) return issues;
  const task = value as unknown as ContentTask;
  issues.push(...validateTaskInput(task, { pillars: [], previousPillar: task.pillar }));
  for (const field of storedTextFields) {
    if (!isCanonicalText(task[field]) || (field === 'priority' && !task.priority)) {
      invalid([field], 'El texto debe estar recortado y normalizado.');
    }
  }
  if (task.tags.some((tag) => !tag || !isCanonicalText(tag)))
    invalid(['tags'], 'Las etiquetas deben estar recortadas y no vacías.');
  if (task.dueDate !== null && !isCalendarDate(task.dueDate))
    invalid(['dueDate'], 'La fecha debe ser válida y estar normalizada.');
  if (typeof task.id !== 'string' || !uuidV4.test(task.id))
    invalid(['id'], 'El identificador debe ser un UUID v4.');
  for (const field of ['createdAt', 'updatedAt'] as const) {
    if (!isUtcInstant(task[field])) invalid([field], 'La fecha debe ser un instante UTC válido.');
  }
  checkStoredState(task, invalid);
  checkStoredDrafts(task, invalid, issues);
  checkStoredDecisions(task, invalid);
  checkStoredHistory(task, invalid);
  const size = taskByteSize(task);
  if (size > limits.taskBytes || (forImport && exceedsImportBudget(task, size))) {
    issues.push({
      path: [],
      code: 'task_too_large',
      message: taskRejectionMessages.task_too_large,
    });
  }
  return issues;
}

function checkStoredState(task: ContentTask, invalid: ReportInvalid): void {
  if ((task.status === 'idea') === isBriefComplete(task))
    invalid(['status'], 'El estado no coincide con el brief y el pilar.');
  if (
    task.assigneeId !== null
      ? !isAgent(task.assigneeId)
      : task.status === 'drafting' || task.status === 'review'
  ) {
    invalid(['assigneeId'], 'El agente asignado no es válido para este estado.');
  }
  if (
    task.blocked !== null &&
    (task.status !== 'drafting' ||
      !isRecord(task.blocked) ||
      !blockingReasons.includes(task.blocked.reason) ||
      !Array.isArray(task.blocked.missing) ||
      !task.blocked.missing.every((item) => typeof item === 'string') ||
      (task.blocked.reason === 'imported' && task.blocked.missing.length !== 0) ||
      !isUtcInstant(task.blocked.at))
  )
    invalid(['blocked'], 'El bloqueo no es válido para este estado.');

  const count = task.outputs.length;
  if (
    count > limits.versions ||
    (count === limits.versions && task.status === 'drafting') ||
    (count !== 0 && (task.status === 'idea' || task.status === 'brief')) ||
    (count === 0 &&
      (hasApprovedStatus(task.status) || task.status === 'review' || task.status === 'rejected'))
  ) {
    invalid(['outputs'], 'La cantidad de versiones no es válida para este estado.');
  }
  if (
    hasApprovedStatus(task.status)
      ? !isVersion(task.approvedVersion, count)
      : task.approvedVersion !== null
  ) {
    invalid(['approvedVersion'], 'La versión aprobada no es válida para este estado.');
  }
  if (
    task.status === 'scheduled'
      ? !isRecord(task.schedule) ||
        typeof task.schedule.date !== 'string' ||
        !isCalendarDate(task.schedule.date) ||
        (task.schedule.time !== null &&
          (typeof task.schedule.time !== 'string' || !isClockTime(task.schedule.time)))
      : task.schedule !== null
  )
    invalid(['schedule'], 'La programación no es válida para este estado.');
  if (
    task.status === 'published'
      ? !isRecord(task.published) ||
        !isUtcInstant(task.published.at) ||
        (task.published.url !== null &&
          (typeof task.published.url !== 'string' || !isPublicationUrl(task.published.url)))
      : task.published !== null
  )
    invalid(['published'], 'La publicación no es válida para este estado.');
}

function checkStoredDrafts(task: ContentTask, invalid: ReportInvalid, issues: TaskIssue[]): void {
  const validFormat =
    isNetwork(task.platform) && NETWORK_FORMATS[task.platform].includes(task.format);
  for (const [i, output] of task.outputs.entries()) {
    if (!isRecord(output)) {
      invalid(['outputs', i], 'La versión debe ser un objeto.');
      continue;
    }
    if (output.version !== i + 1)
      invalid(['outputs', i, 'version'], 'La numeración de las versiones debe ser consecutiva.');
    if (output.basedOn !== null && !isVersion(output.basedOn, i))
      invalid(['outputs', i, 'basedOn'], 'La versión de partida debe ser anterior.');
    if (
      !isAgent(output.agentId) ||
      output.source !== 'simulated' ||
      !isUtcInstant(output.createdAt)
    ) {
      invalid(['outputs', i], 'Los metadatos de la versión no son válidos.');
    }
    if (validFormat) {
      for (const { path, ...issue } of validatePlatformDraft(
        task.platform,
        task.format,
        output.content,
      )) {
        issues.push({ ...issue, path: ['outputs', i, 'content', ...path] });
      }
    }
    for (const { path, ...issue } of validateDraftNotes(output.notes)) {
      issues.push({ ...issue, path: ['outputs', i, ...path] });
    }
    if (!Array.isArray(output.violations))
      invalid(['outputs', i, 'violations'], 'Los incumplimientos deben ser una lista.');
    else {
      for (const [j, violation] of output.violations.entries()) {
        if (!isViolation(violation))
          invalid(['outputs', i, 'violations', j], 'El incumplimiento no es válido.');
      }
    }
  }
}

function hasValidDecisionMetadata(decision: Record<string, unknown>): boolean {
  return isCanonicalText(decision.id) && !!decision.id && isUtcInstant(decision.at);
}

function checkStoredDecisions(task: ContentTask, invalid: ReportInvalid): void {
  const count = task.outputs.length;
  for (const [i, feedback] of task.feedback.entries()) {
    if (!isRecord(feedback)) {
      invalid(['feedback', i], 'El feedback debe ser un objeto.');
      continue;
    }
    if (!isVersion(feedback.version, count))
      invalid(['feedback', i, 'version'], 'La versión revisada debe existir.');
    if (
      !isCanonicalText(feedback.text, limits.feedback) ||
      (feedback.kind === 'changes_requested' && !feedback.text)
    ) {
      invalid(['feedback', i, 'text'], 'El feedback no es válido.');
    }
    if (
      !hasValidDecisionMetadata(feedback) ||
      (feedback.kind !== 'changes_requested' && feedback.kind !== 'rejected')
    ) {
      invalid(['feedback', i], 'Los metadatos del feedback no son válidos.');
    }
  }
  for (const [i, handoff] of task.handoffs.entries()) {
    if (!isRecord(handoff)) {
      invalid(['handoffs', i], 'El traspaso debe ser un objeto.');
      continue;
    }
    if (!isVersion(handoff.fromVersion, count))
      invalid(['handoffs', i, 'fromVersion'], 'La versión de partida debe existir.');
    if (!isCanonicalText(handoff.note, limits.note))
      invalid(['handoffs', i, 'note'], 'La nota no es válida.');
    if (
      !hasValidDecisionMetadata(handoff) ||
      !isAgent(handoff.fromAgentId) ||
      !isAgent(handoff.toAgentId) ||
      handoff.fromAgentId === handoff.toAgentId
    ) {
      invalid(['handoffs', i], 'Los metadatos del traspaso no son válidos.');
    }
  }
}

function checkStoredHistory(task: ContentTask, invalid: ReportInvalid): void {
  let previous: TaskStatus | null = null;
  for (const [i, entry] of task.history.entries()) {
    if (!isRecord(entry) || !isStatus(entry.to)) {
      invalid(['history', i], 'La transición no es válida.');
      continue;
    }
    const legal =
      previous === null
        ? i === 0 && (entry.to === 'idea' || entry.to === 'brief')
        : TASK_TRANSITIONS[previous].includes(entry.to);
    if (entry.from !== previous || !legal || !isUtcInstant(entry.at))
      invalid(['history', i], 'La transición no es válida.');
    previous = entry.to;
  }
  if (previous !== task.status)
    invalid(['history'], 'El historial debe terminar en el estado actual.');
}

export function isCanonicalTask(task: ContentTask): boolean {
  return validateStoredTask(task).length === 0;
}
