import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useStore } from 'zustand';
import {
  FORMAT_LABELS,
  NETWORK_FORMATS,
  NETWORKS,
  PRIORITIES,
  PRIORITY_LABELS,
  TASK_LIMITS,
  validateTaskInput,
  type ContentFormat,
  type NetworkId,
  type Priority,
  type TaskInput,
} from '@ai-hq/domain';
import { useBrandKit } from '../../api/brandKit';
import {
  useCreateTask,
  usePatchTask,
  type TaskEnvelope,
  type TaskMutationResult,
} from '../../api/contentTasks';
import { officeStore, type OfficeStore } from '../../state/store';
import { ListField } from '../brandKit/ListField';
import { focusField } from '../brandKit/focus';
import { messagesByPath, pathKey } from '../brandKit/issues';
import { BUTTON, INPUT, PRIMARY_BUTTON } from '../brandKit/styles';
import { TaskDialog } from './TaskDialog';

const networkName = (id: NetworkId) => NETWORKS.find((n) => n.id === id)?.name ?? id;

/** Form state: the raw input as the user types it (validated as it is, then normalized). */
interface Draft {
  readonly title: string;
  readonly brief: string;
  readonly platform: NetworkId;
  readonly format: ContentFormat | '';
  readonly pillar: string;
  readonly priority: Priority;
  readonly dueDate: string;
  readonly tags: readonly string[];
}

const EMPTY: Draft = {
  title: '',
  brief: '',
  platform: 'instagram',
  format: '',
  pillar: '',
  priority: 'med',
  dueDate: '',
  tags: [],
};

function draftOf(envelope: TaskEnvelope | undefined): Draft {
  if (!envelope) return EMPTY;
  const { task } = envelope;
  return {
    title: task.title,
    brief: task.brief,
    platform: task.platform,
    format: task.format,
    pillar: task.pillar,
    priority: task.priority,
    dueDate: task.dueDate ?? '',
    tags: task.tags,
  };
}

function inputOf(draft: Draft): TaskInput {
  return { ...draft, dueDate: draft.dueDate === '' ? null : draft.dueDate, tags: [...draft.tags] };
}

/** Pillars of the saved brand kit; none while missing or invalid. */
function useKitPillars(): readonly string[] {
  const { data } = useBrandKit();
  return data?.state === 'stored' ? data.brandKit.pillars : [];
}

function Field({
  id,
  label,
  error,
  hint,
  children,
}: {
  id: string;
  label: string;
  error: string | undefined;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="mt-2">
      <label htmlFor={id} className="text-sm text-slate-200">
        {label}
      </label>
      {children}
      {hint ? <p className="text-xs text-amber-300">{hint}</p> : null}
      {error ? (
        <p id={`${id}-error`} className="text-xs text-rose-300">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export interface TaskFormProps {
  readonly store?: OfficeStore;
  /** Edit an existing task (idea/brief); omitted = new task. */
  readonly envelope?: TaskEnvelope;
  onSaved?(result: TaskMutationResult): void;
  onCancel?(): void;
}

/** "Nueva tarea" / "Editar tarea" (US1, ui-contract "Formulario de tarea"). */
export function TaskForm({ store = officeStore, envelope, onSaved, onCancel }: TaskFormProps) {
  const dialog = useStore(store, (s) => s.taskDialog);
  if (!envelope && dialog?.kind !== 'new') return null;
  return <OpenForm store={store} envelope={envelope} onSaved={onSaved} onCancel={onCancel} />;
}

function OpenForm({
  store,
  envelope,
  onSaved,
  onCancel,
}: Required<Pick<TaskFormProps, 'store'>> & TaskFormProps) {
  const id = useId();
  const root = useRef<HTMLFormElement>(null);
  const pillars = useKitPillars();
  const create = useCreateTask();
  const patch = usePatchTask();
  const [draft, setDraft] = useState<Draft>(() => draftOf(envelope));
  const [errors, setErrors] = useState<ReadonlyMap<string, string>>(new Map());
  const [failure, setFailure] = useState<string | null>(null);
  const [focusTarget, setFocusTarget] = useState<string | null>(null);
  const pending = create.isPending || patch.isPending;
  const previousPillar = envelope?.task.pillar;
  // FR-005: after "Brief" only priority, due date and tags can change; the rest is read-only.
  const limited = envelope !== undefined && !['idea', 'brief'].includes(envelope.task.status);

  // The form opens with the focus on "Título" (like the 003 form on "Nicho").
  useEffect(() => focusField(root.current, 'title'), []);

  useEffect(() => {
    if (focusTarget) {
      focusField(root.current, focusTarget);
      setFocusTarget(null);
    }
  }, [focusTarget]);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  const close = () => (onCancel ? onCancel() : store.getState().closeTaskDialog());

  const showIssues = (
    issues: readonly { path: readonly (string | number)[]; message: string }[],
  ) => {
    setErrors(messagesByPath(issues));
    if (issues[0]) setFocusTarget(pathKey(issues[0].path));
  };

  const save = async () => {
    setFailure(null);
    const input = inputOf(draft);
    const issues = validateTaskInput(input, {
      pillars,
      ...(previousPillar !== undefined ? { previousPillar } : {}),
    });
    if (issues.length > 0) return showIssues(issues);
    setErrors(new Map());
    const changes = limited
      ? { priority: input.priority, dueDate: input.dueDate, tags: input.tags }
      : input;
    const result = envelope
      ? await patch.mutateAsync({
          taskId: envelope.task.id,
          revision: envelope.revision,
          patch: changes,
        })
      : await create.mutateAsync(input);
    if (result.ok) {
      if (onSaved) onSaved(result);
      else store.getState().closeTaskDialog();
      return;
    }
    if (result.kind === 'invalid') return showIssues(result.issues);
    // Another tab changed it: show the current values before anything is sent again (T079-08).
    if (result.kind === 'stale') setDraft(draftOf(result.current));
    setFailure(result.message);
  };

  const formats = NETWORK_FORMATS[draft.platform];
  const pillarOptions =
    previousPillar && previousPillar !== '' && !pillars.includes(previousPillar)
      ? [...pillars, previousPillar]
      : pillars;
  const tagErrors = new Map<number, string>();
  for (const [key, message] of errors) {
    const [head, index] = key.split('.');
    if (head === 'tags' && index !== undefined) tagErrors.set(Number(index), message);
  }

  const described = (key: string) => (errors.has(key) ? `${id}-${key}-error` : undefined);
  const invalid = (key: string) => (errors.has(key) ? true : undefined);

  return (
    <TaskDialog
      title={envelope ? 'Editar tarea' : 'Nueva tarea'}
      onClose={close}
      className="w-[36rem]"
    >
      <form
        ref={root}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <Field id={`${id}-title`} label="Título" error={errors.get('title')}>
          <input
            id={`${id}-title`}
            type="text"
            data-field="title"
            className={INPUT}
            value={draft.title}
            readOnly={limited}
            aria-invalid={invalid('title')}
            aria-describedby={described('title')}
            onChange={(e) => set('title', e.target.value)}
          />
          <p className="text-right text-xs text-slate-400">
            {draft.title.length}/{TASK_LIMITS.title}
          </p>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field id={`${id}-platform`} label="Red" error={errors.get('platform')}>
            <select
              id={`${id}-platform`}
              data-field="platform"
              className={INPUT}
              disabled={limited}
              value={draft.platform}
              onChange={(e) => {
                const platform = e.target.value as NetworkId;
                setDraft((current) => ({
                  ...current,
                  platform,
                  format:
                    current.format !== '' && NETWORK_FORMATS[platform].includes(current.format)
                      ? current.format
                      : '',
                }));
              }}
            >
              {NETWORKS.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.name}
                </option>
              ))}
            </select>
          </Field>
          <Field
            id={`${id}-format`}
            label="Formato"
            error={errors.get('format')}
            hint={
              draft.format === '' ? `Elige un formato de ${networkName(draft.platform)}` : undefined
            }
          >
            <select
              id={`${id}-format`}
              data-field="format"
              className={INPUT}
              disabled={limited}
              value={draft.format}
              aria-invalid={invalid('format')}
              aria-describedby={described('format')}
              onChange={(e) => set('format', e.target.value as ContentFormat | '')}
            >
              <option value="">Elige un formato</option>
              {formats.map((f) => (
                <option key={f} value={f}>
                  {FORMAT_LABELS[f]}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field id={`${id}-brief`} label="Brief" error={errors.get('brief')}>
          <textarea
            id={`${id}-brief`}
            rows={4}
            data-field="brief"
            className={INPUT}
            value={draft.brief}
            readOnly={limited}
            aria-invalid={invalid('brief')}
            aria-describedby={described('brief')}
            onChange={(e) => set('brief', e.target.value)}
          />
          <p className="text-right text-xs text-slate-400">
            {draft.brief.length}/{TASK_LIMITS.brief}
          </p>
        </Field>
        <Field
          id={`${id}-pillar`}
          label="Pilar"
          error={errors.get('pillar')}
          hint={pillars.length === 0 ? 'Añade pilares en el brand kit' : undefined}
        >
          <select
            id={`${id}-pillar`}
            data-field="pillar"
            className={INPUT}
            disabled={limited}
            value={draft.pillar}
            aria-invalid={invalid('pillar')}
            aria-describedby={described('pillar')}
            onChange={(e) => set('pillar', e.target.value)}
          >
            <option value="">Sin pilar</option>
            {pillarOptions.map((p) => (
              <option key={p} value={p}>
                {pillars.includes(p) ? p : `${p} (ya no está en el brand kit)`}
              </option>
            ))}
          </select>
        </Field>
        <div className="mt-2 grid grid-cols-2 gap-3">
          <div role="radiogroup" aria-label="Prioridad" data-field="priority" className="text-sm">
            <p className="text-slate-200">Prioridad</p>
            <div className="mt-1 flex gap-3">
              {PRIORITIES.map((p) => (
                <label key={p} className="flex items-center gap-1">
                  <input
                    type="radio"
                    name={`${id}-priority`}
                    checked={draft.priority === p}
                    onChange={() => set('priority', p)}
                  />
                  {PRIORITY_LABELS[p]}
                </label>
              ))}
            </div>
          </div>
          <Field id={`${id}-due`} label="Fecha límite" error={errors.get('dueDate')}>
            <input
              id={`${id}-due`}
              type="date"
              data-field="dueDate"
              className={INPUT}
              value={draft.dueDate}
              aria-invalid={invalid('dueDate')}
              onChange={(e) => set('dueDate', e.target.value)}
            />
          </Field>
        </div>
        <ListField
          label="Etiquetas"
          itemLabel="Etiqueta"
          addLabel="Añadir etiqueta"
          path="tags"
          items={draft.tags}
          max={TASK_LIMITS.tags}
          maxLength={TASK_LIMITS.tag}
          errors={tagErrors}
          listError={errors.get('tags')}
          onChange={(i, value) =>
            set(
              'tags',
              draft.tags.map((t, j) => (j === i ? value : t)),
            )
          }
          onAdd={() => set('tags', [...draft.tags, ''])}
          onRemove={(i) =>
            set(
              'tags',
              draft.tags.filter((_, j) => j !== i),
            )
          }
          onMove={(i, delta) => {
            const tags = [...draft.tags];
            const [moved] = tags.splice(i, 1);
            tags.splice(i + delta, 0, moved!);
            set('tags', tags);
          }}
        />
        {failure ? (
          <p role="alert" className="mt-3 text-sm text-rose-300">
            {failure}
          </p>
        ) : null}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className={BUTTON} onClick={close}>
            Cancelar
          </button>
          <button type="submit" className={PRIMARY_BUTTON} disabled={pending}>
            Guardar
          </button>
        </div>
      </form>
    </TaskDialog>
  );
}
