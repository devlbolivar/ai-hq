import { useEffect, useState, type ReactNode } from 'react';
import { useStore } from 'zustand';
import {
  FORMAT_LABELS,
  NETWORKS,
  PRIORITY_LABELS,
  STATUS_LABELS,
  canDelete,
  type ContentTask,
} from '@ai-hq/domain';
import { useBrandKit } from '../../api/brandKit';
import { useContentTasks, useDeleteTask, type TaskEnvelope } from '../../api/contentTasks';
import { officeStore, type OfficeStore, type TaskAction } from '../../state/store';
import { ConfirmDialog } from '../brandKit/ConfirmDialog';
import { BUTTON } from '../brandKit/styles';
import { AssignDialog } from './AssignDialog';
import { BlockedNotice } from './BlockedNotice';
import { OutputActions } from './OutputActions';
import { ReviewPanel } from './ReviewDialog';
import { TaskDialog } from './TaskDialog';
import { TaskForm } from './TaskForm';
import { formatCivilDate, formatSchedule } from './time';

const networkName = (id: ContentTask['platform']) => NETWORKS.find((n) => n.id === id)?.name ?? id;

const DATE_TIME = new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' });
const when = (iso: string) => DATE_TIME.format(new Date(iso));

/** Final states: the data can only be read (FR-005, FR-009). */
const FROZEN: readonly ContentTask['status'][] = ['rejected', 'published'];

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <li className="flex gap-2">
      <span className="w-28 shrink-0 text-slate-400">{label}</span>
      <span>{children}</span>
    </li>
  );
}

/** Entries of the history in time order: transitions, feedback and handoffs (FR-023). */
export function historyEntries(
  task: ContentTask,
  agentName: (id: string) => string,
): { at: string; text: string }[] {
  const entries = [
    ...task.history.map(({ from, to, at }) => ({
      at,
      text:
        from === null
          ? `Creada en ${STATUS_LABELS[to]}`
          : `${STATUS_LABELS[from]} → ${STATUS_LABELS[to]}`,
    })),
    ...task.feedback.map(({ kind, text, version, at }) => ({
      at,
      text:
        kind === 'changes_requested'
          ? `Cambios pedidos en la versión ${version}: ${text}`
          : `Rechazada en la versión ${version}${text ? `: ${text}` : ''}`,
    })),
    ...task.handoffs.map(({ fromAgentId, toAgentId, note, fromVersion, at }) => ({
      at,
      text: `Pasada de ${agentName(fromAgentId)} a ${agentName(toAgentId)} desde la versión ${fromVersion}${note ? `: ${note}` : ''}`,
    })),
  ];
  // Stable sort: at the same instant the transition goes before what explains it.
  return entries.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

export function TaskDetail({ store = officeStore }: { store?: OfficeStore }) {
  const dialog = useStore(store, (s) => s.taskDialog);
  if (dialog?.kind !== 'detail') return null;
  return <OpenDetail store={store} taskId={dialog.taskId} action={dialog.action} />;
}

function OpenDetail({
  store,
  taskId,
  action,
}: {
  store: OfficeStore;
  taskId: string;
  action: TaskAction | undefined;
}) {
  const query = useContentTasks();
  const close = () => store.getState().closeTaskDialog();
  const envelope = query.data?.find((e) => e.task.id === taskId);

  if (!envelope) {
    return (
      <TaskDialog title="Tarea" onClose={close} className="w-[28rem]">
        <p className="mt-3 text-sm text-slate-300">
          {query.isPending ? 'Cargando…' : 'La tarea ya no existe'}
        </p>
        <div className="mt-4 flex justify-end">
          <button type="button" className={BUTTON} onClick={close}>
            Cerrar
          </button>
        </div>
      </TaskDialog>
    );
  }
  return <Detail store={store} envelope={envelope} action={action} onClose={close} />;
}

function Detail({
  store,
  envelope,
  action,
  onClose,
}: {
  store: OfficeStore;
  envelope: TaskEnvelope;
  action: TaskAction | undefined;
  onClose(): void;
}) {
  const { task } = envelope;
  const team = useStore(store, (s) => s.team);
  const { data: kit } = useBrandKit();
  const remove = useDeleteTask();
  const [editing, setEditing] = useState(false);
  const [assigning, setAssigning] = useState(false);
  // After the detail dialog is shown, so the nested modal opens on top of it.
  useEffect(() => {
    if (action === 'edit') setEditing(true);
    if (action === 'assign') setAssigning(true);
    // Only on open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const agentName = (id: string) => team.find((a) => a.id === id)?.name ?? id;
  const kitPillars = kit?.state === 'stored' ? kit.brandKit.pillars : [];
  // Only flagged once the saved kit has been read (not while it loads).
  const pillar =
    task.pillar === ''
      ? 'Sin pilar'
      : kit === undefined || kitPillars.includes(task.pillar)
        ? task.pillar
        : `${task.pillar} (ya no está en el brand kit)`;
  const deletable = canDelete(task);

  const doDelete = async () => {
    setConfirmDelete(false);
    const result = await remove.mutateAsync({ taskId: task.id, revision: envelope.revision });
    if (result.ok) onClose();
    else setFailure(result.kind === 'invalid' ? 'No se pudo borrar' : result.message);
  };

  return (
    <TaskDialog title={task.title} onClose={onClose} className="w-[52rem]">
      <ul aria-label="Datos de la tarea" className="mt-3 space-y-1 text-sm">
        <Row label="Estado">{STATUS_LABELS[task.status]}</Row>
        <Row label="Red">{networkName(task.platform)}</Row>
        <Row label="Formato">{FORMAT_LABELS[task.format]}</Row>
        <Row label="Pilar">{pillar}</Row>
        <Row label="Prioridad">{PRIORITY_LABELS[task.priority]}</Row>
        {task.assigneeId ? <Row label="Agente">{agentName(task.assigneeId)}</Row> : null}
        {task.dueDate ? <Row label="Fecha límite">{formatCivilDate(task.dueDate)}</Row> : null}
        {task.tags.length > 0 ? <Row label="Etiquetas">{task.tags.join(', ')}</Row> : null}
        {task.schedule ? <Row label="Programada">{formatSchedule(task.schedule)}</Row> : null}
        {task.published ? (
          <Row label="Publicada">
            {when(task.published.at)}
            {task.published.url ? (
              <>
                {' · '}
                <a href={task.published.url} target="_blank" rel="noreferrer" className="underline">
                  {task.published.url}
                </a>
              </>
            ) : null}
          </Row>
        ) : null}
      </ul>
      {task.brief ? (
        <p className="mt-3 text-sm whitespace-pre-wrap text-slate-200">{task.brief}</p>
      ) : null}

      <BlockedNotice store={store} envelope={envelope} />
      <ReviewPanel key={task.id} store={store} envelope={envelope} action={action} />
      <OutputActions key={`out-${task.id}`} envelope={envelope} action={action} />

      <h3 className="mt-4 text-sm font-semibold">Historial</h3>
      <ol aria-label="Historial" className="mt-1 space-y-0.5 text-xs text-slate-300">
        {historyEntries(task, agentName).map((entry, i) => (
          <li key={i}>
            {entry.text} · {when(entry.at)}
          </li>
        ))}
      </ol>

      {failure ? (
        <p role="alert" className="mt-3 text-sm text-rose-300">
          {failure}
        </p>
      ) : null}
      <div className="mt-4 flex items-center gap-2">
        <button
          type="button"
          className={BUTTON}
          disabled={!deletable || remove.isPending}
          aria-describedby={deletable ? undefined : `delete-reason-${task.id}`}
          onClick={() => setConfirmDelete(true)}
        >
          Borrar tarea
        </button>
        {!deletable ? (
          <span id={`delete-reason-${task.id}`} className="text-xs text-slate-400">
            No se puede borrar mientras se redacta
          </span>
        ) : null}
        <span className="flex-1" />
        {task.status === 'brief' ? (
          <button type="button" className={BUTTON} onClick={() => setAssigning(true)}>
            Asignar a…
          </button>
        ) : null}
        {!FROZEN.includes(task.status) ? (
          <button type="button" className={BUTTON} onClick={() => setEditing(true)}>
            Editar
          </button>
        ) : null}
        <button type="button" className={BUTTON} onClick={onClose}>
          Cerrar
        </button>
      </div>

      {editing ? (
        <TaskForm
          store={store}
          envelope={envelope}
          onSaved={() => setEditing(false)}
          onCancel={() => setEditing(false)}
        />
      ) : null}
      {assigning ? (
        <AssignDialog store={store} envelope={envelope} onClose={() => setAssigning(false)} />
      ) : null}
      {confirmDelete ? (
        <ConfirmDialog
          message={`¿Borrar «${task.title}»?`}
          detail="El borrado es definitivo."
          onConfirm={() => void doDelete()}
          onCancel={() => setConfirmDelete(false)}
        />
      ) : null}
    </TaskDialog>
  );
}
