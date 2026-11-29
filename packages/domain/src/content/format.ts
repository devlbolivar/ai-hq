import { FORMAT_LABELS, NETWORKS } from '../brand/catalog';
import type { NetworkId } from '../brand/types';
import { REJECTION_MESSAGES } from './stateMachine';
import { hasApprovedStatus } from './task';
import { publishedFields } from './text';
import type { ContentTask, DraftOutput, Rejection } from './types';

export type FormatResult = { ok: true; text: string } | { ok: false; rejection: Rejection };

function outputText(platform: NetworkId, draft: DraftOutput): string {
  const fields = publishedFields(platform, draft);
  switch (draft.kind) {
    case 'text':
      return fields[0]!.text;
    case 'thread':
      return fields.map(({ text }) => text).join('\n\n---\n\n');
    case 'video': {
      const title = fields.find(({ field }) => field === 'title')?.text;
      const caption = fields[fields.length - 1]!.text;
      return [
        title,
        'Hook: ' + draft.hook,
        draft.beats.map((beat, index) => `${index + 1}. ${beat}`).join('\n'),
        'CTA: ' + draft.cta,
        `Duración: ${draft.durationSec} s\nRatio: ${draft.aspectRatio}`,
        'Caption: ' + caption,
      ]
        .filter(Boolean)
        .join('\n\n');
    }
    case 'carousel':
      return [
        ...draft.slides.map(({ title, body }, index) =>
          [`Slide ${index + 1}: ${title}`.trimEnd(), body].filter(Boolean).join('\n'),
        ),
        'Ratio: ' + draft.aspectRatio,
        'Caption: ' + fields[0]!.text,
      ].join('\n\n');
  }
}

export function formatForClipboard(task: ContentTask): FormatResult {
  const approved =
    hasApprovedStatus(task.status) && task.approvedVersion !== null
      ? task.outputs[task.approvedVersion - 1]
      : undefined;
  if (!approved) {
    return {
      ok: false,
      rejection: { code: 'not_approved', message: REJECTION_MESSAGES.not_approved },
    };
  }
  return { ok: true, text: outputText(task.platform, approved.content) };
}

function formatWithMetadata(task: ContentTask, markdown: boolean): FormatResult {
  const output = formatForClipboard(task);
  if (!output.ok) return output;
  const network = NETWORKS.find(({ id }) => id === task.platform)!.name;
  const metadata = [
    'Red: ' + network,
    'Formato: ' + FORMAT_LABELS[task.format],
    'Pilar: ' + task.pillar,
    'Versión: ' + task.approvedVersion,
  ];
  const title = (markdown ? '# ' : '') + task.title;
  const header = metadata.map((line) => (markdown ? '- ' : '') + line).join('\n');
  return { ok: true, text: [title, header, output.text].join('\n\n') };
}

export function formatMarkdown(task: ContentTask): FormatResult {
  return formatWithMetadata(task, true);
}

export function formatPlainText(task: ContentTask): FormatResult {
  return formatWithMetadata(task, false);
}

export function slugifyTitle(title: string): string {
  return (
    title
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/[^a-z0-9]+/gu, '-')
      .replace(/^-+/u, '')
      .slice(0, 40)
      .replace(/-+$/u, '') || 'tarea'
  );
}

export function exportFileName(task: ContentTask, today: string, ext: 'md' | 'txt'): string {
  return `ai-hq-${task.platform}-${task.format}-${slugifyTitle(task.title)}-${today}.${ext}`;
}
