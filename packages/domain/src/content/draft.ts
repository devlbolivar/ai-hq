import type { ContentFormat, IssuePath, NetworkId } from '../brand/types';
import {
  DEFAULT_ASPECT_RATIO,
  DRAFT_KIND,
  DRAFT_LIMITS as limits,
  DRAFT_MAX_BYTES,
} from './catalog';
import { PLATFORM_RULES } from './rules';
import { countGraphemes, extractHashtags, jsonByteSize, truncateGraphemes } from './text';
import type { DraftIssue, DraftOutput, DraftRequest, ProvisionalDraft } from './types';

const ratios = ['9:16', '4:5', '1:1', '16:9'];
const hashtag = /^#[\p{L}\p{Nd}_][\p{L}\p{M}\p{Nd}_]*$/u;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validateDraftOutput(format: ContentFormat, draft: unknown): DraftIssue[] {
  if (!isRecord(draft))
    return [{ path: [], code: 'invalid_type', message: 'El borrador debe ser un objeto.' }];
  const kind = DRAFT_KIND[format];
  if (draft.kind !== kind) {
    return [
      {
        path: ['kind'],
        code: 'invalid_kind',
        message: 'El tipo de borrador no corresponde al formato.',
      },
    ];
  }

  const issues: DraftIssue[] = [];
  const draftRecord = draft;
  let total = 0;
  function checkText(value: unknown, path: IssuePath, max: number, required = false): void {
    if (typeof value !== 'string') {
      issues.push({ path, code: 'invalid_type', message: 'Debe ser texto.' });
      return;
    }
    const length = countGraphemes(value);
    total += length;
    const trimmed = value.trim();
    if (required && !trimmed) {
      issues.push({ path, code: 'required', message: 'Completa este campo.' });
    } else if (value !== trimmed) {
      issues.push({
        path,
        code: 'not_normalized',
        message: 'Recorta los espacios al inicio y al final.',
      });
    }
    if (length > max)
      issues.push({ path, code: 'too_long', message: `El máximo es de ${max} caracteres.` });
  }

  function checkList(
    field: string,
    min: number,
    max: number,
    checkItem: (item: unknown, path: IssuePath) => void,
  ): void {
    const value = draftRecord[field];
    if (!Array.isArray(value)) {
      issues.push({ path: [field], code: 'invalid_type', message: 'Debe ser una lista.' });
      return;
    }
    if (value.length < min || value.length > max) {
      issues.push({
        path: [field],
        code: 'invalid_count',
        message: `Se requieren entre ${min} y ${max} elementos.`,
      });
    }
    for (const [index, item] of value.entries()) checkItem(item, [field, index]);
  }

  switch (kind) {
    case 'text':
      checkText(draft.text, ['text'], limits.text, true);
      break;
    case 'thread':
      checkList('posts', 1, limits.posts, (item, path) => checkText(item, path, limits.post, true));
      break;
    case 'video':
      checkText(draft.title, ['title'], limits.title);
      checkText(draft.hook, ['hook'], limits.hook, true);
      checkList('beats', 1, limits.beats, (item, path) => checkText(item, path, limits.beat, true));
      checkText(draft.cta, ['cta'], limits.cta, true);
      if (
        typeof draft.durationSec !== 'number' ||
        !Number.isInteger(draft.durationSec) ||
        draft.durationSec < 1 ||
        draft.durationSec > limits.durationSec
      ) {
        issues.push({
          path: ['durationSec'],
          code: 'invalid_duration',
          message: `La duración debe ser un entero entre 1 y ${limits.durationSec} segundos.`,
        });
      }
      checkText(draft.caption, ['caption'], limits.caption);
      break;
    case 'carousel':
      checkList('slides', 1, limits.slides, (item, path) => {
        if (!isRecord(item)) {
          issues.push({
            path,
            code: 'invalid_type',
            message: 'La diapositiva debe ser un objeto.',
          });
          return;
        }
        checkText(item.title, [...path, 'title'], limits.slideTitle);
        checkText(item.body, [...path, 'body'], limits.slideBody);
      });
      checkText(draft.caption, ['caption'], limits.caption);
      break;
  }

  if (
    kind !== 'thread' &&
    !(kind === 'text' && draft.aspectRatio === null) &&
    (typeof draft.aspectRatio !== 'string' || !ratios.includes(draft.aspectRatio))
  ) {
    issues.push({
      path: ['aspectRatio'],
      code: 'invalid_ratio',
      message: 'La proporción no está permitida.',
    });
  }
  checkList('hashtags', 0, limits.hashtags, (item, path) => {
    const length = typeof item === 'string' && hashtag.test(item) ? countGraphemes(item) : 0;
    if (length === 0 || length > limits.hashtag + 1) {
      issues.push({
        path,
        code: 'invalid_hashtag',
        message: 'Usa # seguido de 1 a 100 caracteres de palabra.',
      });
      return;
    }
    total += length;
  });
  if (total > limits.total) {
    issues.push({
      path: [],
      code: 'too_long',
      message: `El borrador supera los ${limits.total} caracteres.`,
    });
  }
  if (issues.length === 0 && jsonByteSize(draft) > DRAFT_MAX_BYTES) {
    issues.push({
      path: [],
      code: 'draft_too_large',
      message: 'El borrador supera su tamaño máximo.',
    });
  }
  return issues;
}

export function validatePlatformDraft(
  platform: NetworkId,
  format: ContentFormat,
  draft: unknown,
): DraftIssue[] {
  const issues = validateDraftOutput(format, draft);
  if (
    platform !== 'youtube' &&
    DRAFT_KIND[format] === 'video' &&
    isRecord(draft) &&
    draft.kind === 'video' &&
    typeof draft.title === 'string' &&
    draft.title !== ''
  ) {
    issues.push({
      path: ['title'],
      code: 'invalid_title',
      message: 'Solo los videos de YouTube llevan título.',
    });
  }
  return issues;
}

export function validateDraftNotes(notes: unknown): DraftIssue[] {
  if (!Array.isArray(notes))
    return [{ path: ['notes'], code: 'invalid_type', message: 'Las notas deben ser una lista.' }];
  const issues: DraftIssue[] = [];
  if (notes.length > limits.notes) {
    issues.push({
      path: ['notes'],
      code: 'too_many',
      message: `El máximo es de ${limits.notes} notas.`,
    });
  }
  for (const [index, note] of notes.entries()) {
    if (
      typeof note !== 'string' ||
      !note ||
      note !== note.trim() ||
      countGraphemes(note) > limits.note
    ) {
      issues.push({
        path: ['notes', index],
        code: 'invalid_note',
        message: `La nota debe tener entre 1 y ${limits.note} caracteres.`,
      });
    }
  }
  if (issues.length === 0 && jsonByteSize(notes) > limits.notesBytes) {
    issues.push({
      path: ['notes'],
      code: 'draft_too_large',
      message: 'Las notas superan su tamaño máximo.',
    });
  }
  return issues;
}

function openingLine(draft: DraftOutput | null): string {
  let opening: string;
  switch (draft?.kind) {
    case 'text':
      opening = draft.text;
      break;
    case 'thread':
      opening = draft.posts[0] ?? '';
      break;
    case 'video':
      opening = draft.title || draft.hook;
      break;
    case 'carousel':
      opening = draft.slides[0]?.title || draft.slides[0]?.body || draft.caption;
      break;
    default:
      opening = '';
      break;
  }
  return truncateGraphemes(opening.split(/\r\n|[\r\n\u2028\u2029]/u, 1)[0]?.trim() ?? '', 280, 400);
}

function draftNotes({ agent, feedback, handoff, previous }: DraftRequest): string[] {
  const notes = [`[Borrador simulado de ${truncateGraphemes(agent.name, 120, 200)}]`];
  if (handoff) {
    const name = truncateGraphemes(handoff.fromAgentName, 120, 200);
    notes.push(`Parte de la versión ${handoff.fromVersion} de ${name}:`);
    if (handoff.note) notes.push('Nota: ' + handoff.note);
  }
  if (feedback.length > 0) {
    notes.push('Cambios aplicados: ' + feedback[feedback.length - 1]);
    if (feedback.length > 1) notes.push('Cambios anteriores mantenidos: ' + (feedback.length - 1));
  }
  if (handoff) {
    let line = openingLine(previous);
    const remaining = limits.notesBytes - jsonByteSize(notes) - 1;
    if (jsonByteSize(line) - 2 > remaining) {
      // Keep the user's feedback and note literal. Each escaped UTF-16 unit takes at most six bytes.
      line = remaining >= 6 ? truncateGraphemes(line, Infinity, Math.floor(remaining / 6)) : '';
    }
    if (line) notes[1] += ' ' + line;
  }
  return notes;
}

export function buildProvisionalDraft(request: DraftRequest): ProvisionalDraft {
  const {
    task: { title, brief, pillar, platform, format },
    agent,
    feedback,
  } = request;
  const rule = PLATFORM_RULES[platform][format];
  const summary = truncateGraphemes(brief, 280);
  const topic = pillar ? 'Pilar: ' + pillar : '';
  const role = 'Enfoque: ' + agent.role;
  const description = [title, summary, topic, role].filter(Boolean).join('\n\n');
  const youtubeTitle =
    platform === 'youtube' && DRAFT_KIND[format] === 'video'
      ? truncateGraphemes(
          title,
          rule?.textMax?.find(({ field }) => field === 'title')?.max ?? limits.title,
        )
      : '';

  const pillarTag = pillar.normalize('NFC').replace(/[^\p{L}\p{M}\p{Nd}_]/gu, '');
  const tags = ['#' + pillarTag, '#' + format].filter((tag) => hashtag.test(tag));
  const usedHashtags = extractHashtags(description).length + extractHashtags(youtubeTitle).length;
  const hashtags = tags.slice(
    0,
    Math.max(0, (rule?.hashtagsMax ?? limits.hashtags) - usedHashtags),
  );
  const suffixLength = hashtags.length ? countGraphemes('\n\n' + hashtags.join(' ')) : 0;
  const textMax = rule?.textMax?.find(({ field }) => field !== 'title')?.max ?? limits.caption;
  const caption = truncateGraphemes(description, textMax - suffixLength);
  const aspectRatio = rule?.aspectRatios?.[0] ?? DEFAULT_ASPECT_RATIO[format];

  let content: DraftOutput;
  switch (DRAFT_KIND[format]) {
    case 'text':
      content = { kind: 'text', text: caption, hashtags, aspectRatio };
      break;
    case 'thread':
      content = {
        kind: 'thread',
        posts: [
          title,
          truncateGraphemes(
            [summary, topic, role].filter(Boolean).join('\n\n'),
            Math.min(textMax, limits.post) - suffixLength,
          ),
        ],
        hashtags,
      };
      break;
    case 'video':
      content = {
        kind: 'video',
        title: youtubeTitle,
        hook: feedback.some((text) => /hook.*(?:cort[oa]|brev[ea])|acort.*hook/iu.test(text))
          ? title
          : truncateGraphemes([title, summary].filter(Boolean).join('\n\n'), limits.hook),
        beats: [summary || title, [topic, role].filter(Boolean).join('\n')],
        cta: 'Comparte tu opinión.',
        durationSec: rule?.durationMaxSec ? Math.floor(rule.durationMaxSec / 2) : 30,
        aspectRatio: aspectRatio ?? '9:16',
        caption,
        hashtags,
      };
      break;
    case 'carousel':
      content = {
        kind: 'carousel',
        slides: [
          { title, body: summary },
          { title: pillar, body: role },
        ],
        aspectRatio: aspectRatio ?? '1:1',
        caption,
        hashtags,
      };
      break;
  }
  return { content, notes: draftNotes(request) };
}
