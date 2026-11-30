import { useEffect, useId, useState } from 'react';
import { useStore } from 'zustand';
import {
  NETWORKS,
  TASK_LIMITS,
  canStartRound,
  type ContentTask,
  type Violation,
} from '@ai-hq/domain';
import { useBrandKit } from '../../api/brandKit';
import { useTaskCommand, type TaskEnvelope, type TaskMutationResult } from '../../api/contentTasks';
import type { OfficeStore, TaskAction } from '../../state/store';
import { BUTTON, INPUT, PRIMARY_BUTTON } from '../brandKit/styles';
import { DraftView } from './DraftView';
import { FeedbackDialog } from './FeedbackDialog';
import { HandoffDialog } from './HandoffDialog';
import { PhonePreview } from './PhonePreview';
import { TaskDialog } from './TaskDialog';
import { failureMessage } from './useAssignTask';

const DATE_TIME = new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' });
const networkName = (id: ContentTask['platform']) => NETWORKS.find((n) => n.id === id)?.name ?? id;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** One violation: its message and, below, the field, the value found and the limit (FR-023). */
function ViolationItem({ violation }: { violation: Violation }) {
  return (
    <li>
      {violation.message}
      <span className="block text-slate-400">
        {`${violation.field}: ${violation.actual} (límite ${violation.limit})`}
      </span>
    </li>
  );
}

type Modal = 'approve' | 'changes' | 'reject' | 'handoff' | null;

/**
 * The draft of a task with versions (review and later): phone preview of the chosen version, its
 * data, violations and notes; in "En revisión", the decisions (US3, FR-021–FR-026).
 */
export function ReviewPanel({
  store,
  envelope,
  action,
}: {
  store: OfficeStore;
  envelope: TaskEnvelope;
  /** Opened from a drop or "Mover…": the decision dialog to show first. */
  action?: TaskAction | undefined;
}) {
  const { task } = envelope;
  const latest = task.outputs.length;
  const team = useStore(store, (s) => s.team);
  const { data: kit } = useBrandKit();
  const [shown, setShown] = useState(latest);
  const [modal, setModal] = useState<Modal>(null);
  /** Revision on screen when the approval confirmation opened (FR-021a, T079-05). */
  const [pinned, setPinned] = useState<number | null>(null);
  // From a drop or "Mover…": open the decision after the parent dialog is shown, so the nested
  // modal goes on top of it (both use showModal; the later call wins the top layer).
  useEffect(() => {
    if (
      envelope.task.status === 'review' &&
      (action === 'approve' || action === 'changes' || action === 'reject')
    )
      setModal(action);
    // Only on open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [failure, setFailure] = useState<string | null>(null);
  const approve = useTaskCommand('approve');
  const requestChanges = useTaskCommand('request-changes');
  const reject = useTaskCommand('reject');
  const versionId = useId();

  // A new version (or another tab) moves the view to the latest one.
  useEffect(() => setShown(latest), [latest]);

  if (latest === 0) return null;
  const version = task.outputs[Math.min(shown, latest) - 1]!;
  const agentName = team.find((a) => a.id === version.agentId)?.name ?? version.agentId;
  const handle =
    kit?.state === 'stored' ? kit.brandKit.networks[task.platform].handle || null : null;
  const reviewing = task.status === 'review';
  const onLatest = shown === latest;
  const roundBlocked = canStartRound(task);
  const pending = approve.isPending || requestChanges.isPending || reject.isPending;
  const violations = task.outputs[latest - 1]!.violations;

  const settle = (result: TaskMutationResult) => {
    if (result.ok) {
      setModal(null);
      setFailure(null);
    } else {
      setFailure(failureMessage(result));
      if (result.kind === 'stale') setModal(null);
    }
  };
  const base = { taskId: task.id, revision: envelope.revision };

  return (
    <section aria-label="Borrador" className="mt-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span>
          Versión {Math.min(shown, latest)} de {latest} · {agentName} ·{' '}
          {DATE_TIME.format(new Date(version.createdAt))}
        </span>
        {version.source === 'simulated' ? (
          <span className="rounded bg-slate-700 px-1.5 text-xs">Borrador simulado</span>
        ) : null}
        {latest > 1 ? (
          <span className="ml-auto flex items-center gap-1 text-xs">
            <label htmlFor={versionId}>Versión</label>
            <select
              id={versionId}
              className="rounded border border-slate-600 bg-slate-800 px-1 py-0.5"
              value={shown}
              onChange={(e) => setShown(Number(e.target.value))}
            >
              {task.outputs.map((o) => (
                <option key={o.version} value={o.version}>
                  {o.version}
                </option>
              ))}
            </select>
          </span>
        ) : null}
      </div>
      <div className="mt-2 grid grid-cols-[18rem_1fr] gap-4">
        <PhonePreview platform={task.platform} handle={handle}>
          <DraftView draft={version.content} platform={task.platform} />
        </PhonePreview>
        <div className="text-sm">
          {version.violations.length > 0 ? (
            <>
              <h4 className="font-semibold text-amber-200">
                {plural(version.violations.length, 'incumplimiento', 'incumplimientos')}
              </h4>
              <ul aria-label="Incumplimientos" className="mt-1 list-disc space-y-0.5 pl-5 text-xs">
                {version.violations.map((v, i) => (
                  <ViolationItem key={i} violation={v} />
                ))}
              </ul>
            </>
          ) : (
            <p className="text-emerald-300">Cumple las reglas de {networkName(task.platform)}</p>
          )}
          {task.platform === 'x' ? (
            <p className="mt-1 text-xs text-slate-400">X cuenta URLs y emojis con otro peso</p>
          ) : null}
          {version.notes.length > 0 ? (
            <>
              <h4 className="mt-3 font-semibold">Notas</h4>
              <ul
                aria-label="Notas del borrador"
                className="mt-1 space-y-0.5 text-xs text-slate-300"
              >
                {version.notes.map((note, i) => (
                  <li key={i}>{note}</li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
      </div>

      {failure ? (
        <p role="alert" className="mt-3 text-sm text-rose-300">
          {failure}
        </p>
      ) : null}

      {reviewing ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={PRIMARY_BUTTON}
            disabled={!onLatest || pending}
            onClick={() => {
              if (violations.length > 0) {
                setPinned(envelope.revision);
                setFailure(null);
                return setModal('approve');
              }
              void approve
                .mutateAsync({ ...base, body: { confirmViolations: false } })
                .then(settle);
            }}
          >
            Aprobar
          </button>
          <button
            type="button"
            className={BUTTON}
            disabled={!onLatest || pending || roundBlocked !== null}
            onClick={() => setModal('changes')}
          >
            Pedir cambios
          </button>
          <button
            type="button"
            className={BUTTON}
            disabled={!onLatest || pending || roundBlocked !== null}
            onClick={() => setModal('handoff')}
          >
            Pasar a…
          </button>
          <button
            type="button"
            className={BUTTON}
            disabled={!onLatest || pending}
            onClick={() => setModal('reject')}
          >
            Rechazar
          </button>
          {!onLatest ? (
            <span className="text-xs text-slate-400">Vuelve a la última versión para decidir</span>
          ) : roundBlocked ? (
            <span className="text-xs text-amber-300">{roundBlocked.message}</span>
          ) : null}
        </div>
      ) : null}

      {modal === 'approve' ? (
        <ApproveConfirm
          task={task}
          pending={approve.isPending}
          failure={failure}
          onCancel={() => {
            setModal(null);
            setFailure(null);
          }}
          onConfirm={() =>
            void approve
              .mutateAsync({
                ...base,
                revision: pinned ?? envelope.revision,
                body: { confirmViolations: true },
              })
              .then(settle)
          }
        />
      ) : null}
      {modal === 'changes' ? (
        <FeedbackDialog
          pending={requestChanges.isPending}
          failure={failure}
          onClose={() => setModal(null)}
          onSend={(feedback) =>
            void requestChanges.mutateAsync({ ...base, body: { feedback } }).then(settle)
          }
        />
      ) : null}
      {modal === 'handoff' ? (
        <HandoffDialog store={store} envelope={envelope} onClose={() => setModal(null)} />
      ) : null}
      {modal === 'reject' ? (
        <RejectConfirm
          pending={reject.isPending}
          onCancel={() => setModal(null)}
          onConfirm={(reason) =>
            void reject.mutateAsync({ ...base, body: { reason } }).then(settle)
          }
        />
      ) : null}
    </section>
  );
}

function ApproveConfirm({
  task,
  pending,
  failure,
  onConfirm,
  onCancel,
}: {
  task: ContentTask;
  pending: boolean;
  failure: string | null;
  onConfirm(): void;
  onCancel(): void;
}) {
  const violations = task.outputs.at(-1)!.violations;
  return (
    <TaskDialog
      role="alertdialog"
      title={`¿Aprobar con ${plural(violations.length, 'incumplimiento', 'incumplimientos')}?`}
      onClose={onCancel}
      className="w-[28rem]"
    >
      <ul className="mt-2 list-disc space-y-0.5 pl-5 text-sm text-amber-200">
        {violations.map((v, i) => (
          <ViolationItem key={i} violation={v} />
        ))}
      </ul>
      {failure ? (
        <p role="alert" className="mt-2 text-sm text-rose-300">
          {failure}
        </p>
      ) : null}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className={BUTTON} onClick={onCancel}>
          Cancelar
        </button>
        <button type="button" className={PRIMARY_BUTTON} disabled={pending} onClick={onConfirm}>
          Aprobar igualmente
        </button>
      </div>
    </TaskDialog>
  );
}

function RejectConfirm({
  pending,
  onConfirm,
  onCancel,
}: {
  pending: boolean;
  onConfirm(reason: string): void;
  onCancel(): void;
}) {
  const id = useId();
  const [reason, setReason] = useState('');
  return (
    <TaskDialog
      role="alertdialog"
      title="¿Rechazar la tarea?"
      onClose={onCancel}
      className="w-[28rem]"
    >
      <label htmlFor={id} className="mt-3 block text-sm text-slate-200">
        Motivo (opcional)
      </label>
      <textarea
        id={id}
        rows={3}
        className={INPUT}
        value={reason}
        maxLength={TASK_LIMITS.note}
        onChange={(e) => setReason(e.target.value)}
      />
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className={BUTTON} onClick={onCancel}>
          Cancelar
        </button>
        <button
          type="button"
          className={PRIMARY_BUTTON}
          disabled={pending}
          onClick={() => onConfirm(reason)}
        >
          Rechazar
        </button>
      </div>
    </TaskDialog>
  );
}
