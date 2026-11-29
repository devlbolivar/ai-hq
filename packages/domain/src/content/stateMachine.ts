import { marketingTeam } from '../agents/seed';
import { TASK_LIMITS, TASK_MAX_BYTES, VERSION_RESERVE_BYTES } from './catalog';
import { validateDraftNotes, validatePlatformDraft } from './draft';
import { checkDraft } from './rules';
import {
  findMarketingAgent,
  isCalendarDate,
  isClockTime,
  isPublicationUrl,
  TASK_TRANSITIONS,
  taskRejectionMessages,
  updateTask,
} from './task';
import { taskByteSize } from './text';
import type {
  BusyAgents,
  ContentTask,
  DraftVersion,
  GateResult,
  Rejection,
  RejectionCode,
  TaskCommand,
  TaskStatus,
} from './types';

export const REJECTION_MESSAGES: Readonly<Record<RejectionCode, string>> = {
  invalid_transition: 'Esta acción no está disponible en el estado actual',
  brief_incomplete: 'Completa el brief y el pilar antes de asignar',
  agent_busy: '<Agente> está ocupado con «<tarea>»',
  unknown_agent: 'El agente no está en el catálogo',
  same_agent: 'Elige un agente distinto del asignado',
  generation_blocked: 'Completa los datos de marca y de la red antes de generar',
  not_blocked: 'La tarea no está bloqueada',
  blocked: 'La tarea está bloqueada. Reintenta antes de producir',
  violations_unconfirmed: 'Confirma los incumplimientos antes de aprobar',
  feedback_required: 'Escribe el feedback antes de pedir cambios',
  version_limit: 'La tarea ha alcanzado el límite de 20 versiones: apruébala o recházala',
  invalid_draft: 'El borrador no cumple la estructura del formato',
  date_in_past: 'La fecha de programación debe ser hoy o posterior',
  invalid_date: 'Introduce una fecha y hora de programación válidas',
  invalid_url: 'Introduce un enlace absoluto http o https de hasta 2048 caracteres',
  text_too_long: 'El texto supera el máximo de 1000 caracteres',
  not_approved: 'Solo puedes copiar o exportar una versión aprobada',
  ...taskRejectionMessages,
};

type CommandResult = { ok: true; task: ContentTask } | { ok: false; rejection: Rejection };
type DeniedGate = Extract<GateResult, { allowed: false }>;

const commandStates: Readonly<Record<TaskCommand['type'], readonly TaskStatus[]>> = {
  assign: ['brief', 'idea'],
  produce: ['drafting'],
  retry: ['drafting'],
  approve: ['review'],
  request_changes: ['review'],
  handoff: ['review'],
  reject: ['review'],
  schedule: ['approved', 'scheduled'],
  unschedule: ['scheduled'],
  publish: ['approved', 'scheduled'],
};

const transitionMessages: Readonly<Record<TaskCommand['type'], string>> = {
  assign: 'Una tarea solo se asigna desde Brief',
  produce: 'Una tarea solo se produce desde Redactando',
  retry: 'Una tarea solo se reintenta desde Redactando',
  approve: 'Una tarea solo se aprueba desde En revisión',
  request_changes: 'Solo se pueden pedir cambios desde En revisión',
  handoff: 'Una tarea solo se pasa a otro agente desde En revisión',
  reject: 'Una tarea solo se rechaza desde En revisión',
  schedule: 'Una tarea solo se programa desde Aprobada o Programada',
  unschedule: 'Una tarea solo se desprograma desde Programada',
  publish: 'Una tarea solo se publica desde Aprobada o Programada',
};

function rejection(code: RejectionCode, message = REJECTION_MESSAGES[code]): Rejection {
  return { code, message };
}

function fail(code: RejectionCode): CommandResult {
  return { ok: false, rejection: rejection(code) };
}

function busyRejection(agentId: string, busy: BusyAgents): Rejection | null {
  if (!Object.hasOwn(busy, agentId)) return null;
  const name = findMarketingAgent(agentId)?.name ?? agentId;
  return rejection(
    'agent_busy',
    REJECTION_MESSAGES.agent_busy.replace(/<Agente>|<tarea>/gu, (token) =>
      token === '<Agente>' ? name : busy[agentId]!,
    ),
  );
}

function fits(task: ContentTask, reserve = 0): boolean {
  return taskByteSize(task) + reserve <= TASK_MAX_BYTES;
}

function finish(task: ContentTask): CommandResult {
  return fits(task) ? { ok: true, task } : fail('task_too_large');
}

function startRound(task: ContentTask, gate: GateResult): CommandResult {
  if (!fits(task, VERSION_RESERVE_BYTES)) return fail('task_too_large');
  if (!gate.allowed) {
    return { ok: false, rejection: { ...rejection('generation_blocked'), missing: gate.missing } };
  }
  return { ok: true, task };
}

function block(task: ContentTask, { reason, missing }: DeniedGate, now: string): CommandResult {
  return finish(updateTask(task, { blocked: { reason, missing, at: now } }, now));
}

function addFeedback(
  task: ContentTask,
  kind: 'changes_requested' | 'rejected',
  text: string,
  id: string,
  now: string,
): ContentTask {
  return updateTask(
    task,
    {
      status: kind === 'rejected' ? 'rejected' : 'drafting',
      blocked: null,
      feedback: [...task.feedback, { id, kind, text, version: task.outputs.length, at: now }],
    },
    now,
  );
}

function addHandoff(
  task: ContentTask,
  toAgentId: string,
  note: string,
  id: string,
  now: string,
): ContentTask {
  return updateTask(
    task,
    {
      status: 'drafting',
      blocked: null,
      assigneeId: toAgentId,
      handoffs: [
        ...task.handoffs,
        {
          id,
          fromAgentId: task.assigneeId!,
          toAgentId,
          note,
          fromVersion: task.outputs.length,
          at: now,
        },
      ],
    },
    now,
  );
}

export function applyCommand(
  task: ContentTask,
  command: TaskCommand,
  { now, newId }: { now: string; newId: () => string },
): CommandResult {
  if (!commandStates[command.type].includes(task.status)) {
    return {
      ok: false,
      rejection: rejection('invalid_transition', transitionMessages[command.type]),
    };
  }

  switch (command.type) {
    case 'assign': {
      if (task.status === 'idea') return fail('brief_incomplete');
      if (!findMarketingAgent(command.agentId)) return fail('unknown_agent');
      const busy = busyRejection(command.agentId, command.busy);
      if (busy) return { ok: false, rejection: busy };
      return startRound(
        updateTask(
          task,
          {
            status: 'drafting',
            assigneeId: command.agentId,
            blocked: null,
          },
          now,
        ),
        command.gate,
      );
    }
    case 'produce': {
      const blocked = canProduce(task);
      if (blocked) return { ok: false, rejection: blocked };
      if (!command.gate.allowed) return block(task, command.gate, now);
      const draft = command.draft;
      if (
        !draft ||
        validatePlatformDraft(task.platform, task.format, draft.content).length ||
        validateDraftNotes(draft.notes).length
      ) {
        return fail('invalid_draft');
      }
      const previous = task.outputs.at(-1);
      const output: DraftVersion = {
        version: task.outputs.length + 1,
        agentId: task.assigneeId!,
        source: 'simulated',
        basedOn: previous?.version ?? null,
        content: draft.content,
        notes: draft.notes,
        violations: checkDraft(task.platform, task.format, draft.content),
        createdAt: now,
      };
      return finish(
        updateTask(task, { status: 'review', outputs: [...task.outputs, output] }, now),
      );
    }
    case 'retry':
      if (!task.blocked) return fail('not_blocked');
      return command.gate.allowed
        ? finish(updateTask(task, { blocked: null }, now))
        : block(task, command.gate, now);
    case 'approve': {
      const reviewed = task.outputs[task.outputs.length - 1]!;
      if (!command.confirmViolations && reviewed.violations.length)
        return fail('violations_unconfirmed');
      return finish(
        updateTask(task, { status: 'approved', approvedVersion: reviewed.version }, now),
      );
    }
    case 'request_changes': {
      const text = command.feedback.trim();
      if (!text) return fail('feedback_required');
      if (text.length > TASK_LIMITS.feedback) return fail('text_too_long');
      if (task.outputs.length >= TASK_LIMITS.versions) return fail('version_limit');
      const busy = busyRejection(task.assigneeId!, command.busy);
      if (busy) return { ok: false, rejection: busy };
      return startRound(addFeedback(task, 'changes_requested', text, newId(), now), command.gate);
    }
    case 'handoff': {
      if (!findMarketingAgent(command.toAgentId)) return fail('unknown_agent');
      if (command.toAgentId === task.assigneeId) return fail('same_agent');
      const busy = busyRejection(command.toAgentId, command.busy);
      if (busy) return { ok: false, rejection: busy };
      if (task.outputs.length >= TASK_LIMITS.versions) return fail('version_limit');
      const note = command.note.trim();
      if (note.length > TASK_LIMITS.note) return fail('text_too_long');
      return startRound(addHandoff(task, command.toAgentId, note, newId(), now), command.gate);
    }
    case 'reject': {
      const reason = command.reason.trim();
      if (reason.length > TASK_LIMITS.note) return fail('text_too_long');
      return finish(addFeedback(task, 'rejected', reason, newId(), now));
    }
    case 'schedule': {
      const { date, time, today } = command;
      if (!isCalendarDate(date)) return fail('invalid_date');
      if (date < today) return fail('date_in_past');
      if (time !== null && !isClockTime(time)) return fail('invalid_date');
      return finish(updateTask(task, { status: 'scheduled', schedule: { date, time } }, now));
    }
    case 'unschedule':
      return finish(updateTask(task, { status: 'approved', schedule: null }, now));
    case 'publish': {
      const url = command.url?.trim() ?? null;
      if (url !== null && !isPublicationUrl(url)) return fail('invalid_url');
      return finish(
        updateTask(task, { status: 'published', schedule: null, published: { at: now, url } }, now),
      );
    }
  }
}

export function availableMoves(task: ContentTask): readonly TaskStatus[] {
  return task.status === 'drafting' ? [] : TASK_TRANSITIONS[task.status];
}

export function canProduce(task: ContentTask): Rejection | null {
  if (task.status !== 'drafting')
    return rejection('invalid_transition', transitionMessages.produce);
  return task.blocked ? rejection('blocked') : null;
}

export function canStartRound(task: ContentTask): Rejection | null {
  if (task.outputs.length >= TASK_LIMITS.versions) return rejection('version_limit');
  // Preview empty notes and feedback using a server UUID and the task's clock precision.
  const id = '00000000-0000-4000-8000-000000000000';
  const at = task.updatedAt;
  const feedback = addFeedback(task, 'changes_requested', '', id, at);
  const largestAgentId = marketingTeam.reduce(
    (longest, agent) =>
      agent.id !== task.assigneeId && agent.id.length > longest.length ? agent.id : longest,
    '',
  );
  const handoff = addHandoff(task, largestAgentId, '', id, at);
  return fits(feedback, VERSION_RESERVE_BYTES) && fits(handoff, VERSION_RESERVE_BYTES)
    ? null
    : rejection('task_too_large');
}

export function isHandoffRound(task: ContentTask): boolean {
  return (
    task.status === 'drafting' &&
    task.handoffs.some(({ fromVersion }) => fromVersion === task.outputs.length)
  );
}
