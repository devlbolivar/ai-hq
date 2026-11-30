import { useRef, useState } from 'react';
import { useIsMutating } from '@tanstack/react-query';
import { useImport, type StoredState } from '../../api/brandKit';
import { ConfirmDialog } from './ConfirmDialog';
import { checkImportFile, replaceQuestion, type ImportSections } from './exchange';
import { issueText } from './issues';
import { BUTTON } from './styles';

interface ImportJsonButtonProps {
  /** Unsaved changes in the form that the import would discard (US5-3). */
  readonly dirty?: boolean;
  readonly disabled?: boolean;
  readonly className?: string;
  onImported?(state: StoredState): void;
}

type Outcome =
  | { readonly kind: 'idle' }
  | { readonly kind: 'imported'; readonly text: string }
  | { readonly kind: 'errors'; readonly errors: readonly string[] };

/** "Importar JSON": file picker, browser check, confirmation and import (US5, FR-028). */
export function ImportJsonButton({
  dirty = false,
  disabled = false,
  className = BUTTON,
  onImported,
}: ImportJsonButtonProps) {
  const input = useRef<HTMLInputElement>(null);
  const importing = useImport();
  const mutating = useIsMutating();
  const [pending, setPending] = useState<{ text: string; sections: ImportSections } | null>(null);
  const [outcome, setOutcome] = useState<Outcome>({ kind: 'idle' });

  const pick = async (file: File | undefined) => {
    if (input.current) input.current.value = '';
    if (!file) return;
    const check = await checkImportFile(file);
    if (check.ok) {
      setOutcome({ kind: 'idle' });
      setPending({ text: check.text, sections: check.sections });
    } else setOutcome({ kind: 'errors', errors: check.errors });
  };

  const confirm = async () => {
    const file = pending;
    setPending(null);
    if (file === null) return;
    try {
      const result = await importing.mutateAsync(file.text);
      if (result.ok) {
        const kit = result.imported.includes('brandKit');
        const tasks = result.imported.includes('contentTasks');
        setOutcome({
          kind: 'imported',
          text:
            kit && tasks
              ? 'Brand kit y tareas importados'
              : tasks
                ? 'Tareas importadas'
                : 'Brand kit importado',
        });
        if (result.brandKit) onImported?.(result.brandKit);
      } else setOutcome({ kind: 'errors', errors: result.issues.map(issueText) });
    } catch {
      setOutcome({ kind: 'errors', errors: ['No se pudo importar'] });
    }
  };

  return (
    <>
      <button
        type="button"
        className={className}
        disabled={disabled || mutating > 0}
        onClick={() => input.current?.click()}
      >
        Importar JSON
      </button>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        hidden
        aria-hidden="true"
        tabIndex={-1}
        onChange={(event) => void pick(event.target.files?.[0])}
      />
      {outcome.kind === 'imported' ? (
        <span role="status" className="text-sm text-emerald-300">
          {outcome.text}
        </span>
      ) : null}
      {outcome.kind === 'errors' ? (
        <ul role="alert" className="mt-1 list-disc pl-4 text-xs text-rose-300">
          {outcome.errors.map((error, index) => (
            <li key={index}>{error}</li>
          ))}
        </ul>
      ) : null}
      {pending !== null ? (
        <ConfirmDialog
          message={replaceQuestion(pending.sections)}
          detail={
            dirty && pending.sections.brandKit
              ? 'Hay cambios sin guardar en el formulario que se descartarán.'
              : undefined
          }
          onConfirm={() => void confirm()}
          onCancel={() => setPending(null)}
        />
      ) : null}
    </>
  );
}
