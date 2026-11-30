import { useEffect, useState } from 'react';
import {
  exportFileName,
  formatForClipboard,
  formatMarkdown,
  formatPlainText,
  type ContentTask,
} from '@ai-hq/domain';
import { useTaskCommand, type TaskEnvelope, type TaskMutationResult } from '../../api/contentTasks';
import type { TaskAction } from '../../state/store';
import { ConfirmDialog } from '../brandKit/ConfirmDialog';
import { BUTTON } from '../brandKit/styles';
import { CopyFallback } from './CopyFallback';
import { PublishDialog } from './PublishDialog';
import { ScheduleDialog } from './ScheduleDialog';
import { failureMessage } from './useAssignTask';
import { localToday } from './useClock';

const OUT: readonly ContentTask['status'][] = ['approved', 'scheduled', 'published'];

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(url);
}

type Modal = 'schedule' | 'publish' | 'unschedule' | null;

/**
 * Copy, export, schedule and publish of an approved task (US5). Only approved, scheduled or
 * published tasks have them, and always on the approved version (FR-033, constitución III).
 */
export function OutputActions({
  envelope,
  action,
}: {
  envelope: TaskEnvelope;
  action?: TaskAction | undefined;
}) {
  const { task } = envelope;
  const [copy, setCopy] = useState<'idle' | 'copied' | { fallback: string }>('idle');
  const [modal, setModal] = useState<Modal>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const schedule = useTaskCommand('schedule');
  const unschedule = useTaskCommand('unschedule');
  const publish = useTaskCommand('publish');

  // From a drop or "Mover…", after the parent dialog is on screen (nested modal on top).
  useEffect(() => {
    if (action === 'schedule' || action === 'publish' || action === 'unschedule') setModal(action);
    // Only on open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!OUT.includes(task.status)) return null;
  const base = { taskId: task.id, revision: envelope.revision };
  const settle = (result: TaskMutationResult) => {
    if (result.ok) {
      setModal(null);
      setFailure(null);
    } else setFailure(failureMessage(result));
  };

  const onCopy = async () => {
    const result = formatForClipboard(task);
    if (!result.ok) return;
    try {
      await navigator.clipboard.writeText(result.text);
      setCopy('copied');
    } catch {
      setCopy({ fallback: result.text });
    }
  };
  const onExport = (ext: 'md' | 'txt') => {
    const result = ext === 'md' ? formatMarkdown(task) : formatPlainText(task);
    if (result.ok) download(exportFileName(task, localToday(), ext), result.text);
  };

  return (
    <section aria-label="Salida" className="mt-4">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={BUTTON} onClick={() => void onCopy()}>
          Copiar
        </button>
        <button type="button" className={BUTTON} onClick={() => onExport('md')}>
          Exportar .md
        </button>
        <button type="button" className={BUTTON} onClick={() => onExport('txt')}>
          Exportar .txt
        </button>
        {task.status === 'approved' ? (
          <button type="button" className={BUTTON} onClick={() => setModal('schedule')}>
            Programar
          </button>
        ) : null}
        {task.status === 'scheduled' ? (
          <>
            <button type="button" className={BUTTON} onClick={() => setModal('schedule')}>
              Cambiar fecha
            </button>
            <button type="button" className={BUTTON} onClick={() => setModal('unschedule')}>
              Desprogramar
            </button>
          </>
        ) : null}
        {task.status !== 'published' ? (
          <button type="button" className={BUTTON} onClick={() => setModal('publish')}>
            Marcar publicada
          </button>
        ) : null}
        {copy === 'copied' ? (
          <span role="status" className="text-xs text-emerald-300">
            Copiado
          </span>
        ) : null}
      </div>
      {typeof copy === 'object' ? <CopyFallback text={copy.fallback} /> : null}
      {failure && modal === null ? (
        <p role="alert" className="mt-2 text-sm text-rose-300">
          {failure}
        </p>
      ) : null}

      {modal === 'schedule' ? (
        <ScheduleDialog
          title={task.status === 'scheduled' ? 'Cambiar fecha' : 'Programar'}
          today={localToday()}
          initial={task.schedule}
          pending={schedule.isPending}
          failure={failure}
          onClose={() => {
            setModal(null);
            setFailure(null);
          }}
          onSubmit={(date, time) =>
            void schedule.mutateAsync({ ...base, body: { date, time } }).then(settle)
          }
        />
      ) : null}
      {modal === 'publish' ? (
        <PublishDialog
          pending={publish.isPending}
          failure={failure}
          onClose={() => {
            setModal(null);
            setFailure(null);
          }}
          onSubmit={(url) => void publish.mutateAsync({ ...base, body: { url } }).then(settle)}
        />
      ) : null}
      {modal === 'unschedule' ? (
        <ConfirmDialog
          message="¿Desprogramar la tarea?"
          detail="Vuelve a Aprobada y se borra la fecha."
          onCancel={() => setModal(null)}
          onConfirm={() => void unschedule.mutateAsync({ ...base, body: {} }).then(settle)}
        />
      ) : null}
    </section>
  );
}
