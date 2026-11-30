import { aiHqExportSchema, IMPORT_MAX_BYTES, parseExportFile } from '@ai-hq/shared';
import { ApiError, parseBody } from '../../api/client';
import { issueText } from './issues';

const FALLBACK_NAME = 'ai-hq-export.json';

/** File name of the `Content-Disposition` header (`filename="…"`). */
export function fileNameOf(disposition: string | null): string {
  return /filename="([^"]+)"/.exec(disposition ?? '')?.[1] ?? FALLBACK_NAME;
}

/** Hands the browser a file to save. */
export function saveFile(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(url);
}

/** Downloads the export of the saved brand kit (FR-027); returns the file name. */
export async function downloadExport(): Promise<string> {
  let response: Response;
  try {
    response = await fetch(new URL('/api/export', window.location.href));
  } catch {
    throw new ApiError('No se pudo exportar', null);
  }
  if (response.status !== 200) throw new ApiError('No se pudo exportar', response.status);
  const body: unknown = await response.json();
  const parsed = parseBody(aiHqExportSchema, { status: response.status, body });
  const name = fileNameOf(response.headers.get('content-disposition'));
  // Compact: the export with everything at its maximum must fit IMPORT_MAX_BYTES (004, FR-040a).
  saveFile(new Blob([JSON.stringify(parsed)], { type: 'application/json' }), name);
  return name;
}

/** What an import file replaces: the brand kit and/or all tasks (004, FR-040). */
export interface ImportSections {
  readonly brandKit: boolean;
  /** Number of tasks in the file, or null when it has no task section. */
  readonly tasks: number | null;
}

export type ImportCheck =
  | { readonly ok: true; readonly text: string; readonly sections: ImportSections }
  | { readonly ok: false; readonly errors: readonly string[] };

/**
 * Checks an import file in the browser before asking for confirmation (FR-028): the size first,
 * without reading it (US5-5), then the shared `parseExportFile` on its text.
 */
export async function checkImportFile(file: File): Promise<ImportCheck> {
  if (file.size > IMPORT_MAX_BYTES)
    return { ok: false, errors: ['Archivo demasiado grande (máximo 32 MB)'] };
  const text = await file.text();
  const parsed = parseExportFile(text);
  if (!parsed.ok) return { ok: false, errors: parsed.issues.map(issueText) };
  const { sections } = parsed.export;
  const tasks = 'contentTasks' in sections ? (sections.contentTasks?.length ?? null) : null;
  return { ok: true, text, sections: { brandKit: sections.brandKit !== undefined, tasks } };
}

/** The confirmation question of an import (ui-contract "Import/export"). */
export function replaceQuestion({ brandKit, tasks }: ImportSections): string {
  if (tasks === null) return '¿Sustituir el brand kit actual?';
  return brandKit
    ? `¿Sustituir el brand kit y todas las tareas (${tasks})?`
    : `¿Sustituir todas las tareas (${tasks})?`;
}
