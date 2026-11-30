import type { NetworkId } from '../brand/types';
import type { ContentTask, DraftOutput } from './types';

// The domain's TypeScript library is ES-only. TextEncoder is provided by both runtimes.
declare const TextEncoder: new () => { encode(text: string): Uint8Array };

const segmenter = new Intl.Segmenter('es', { granularity: 'grapheme' });
const hashtagPattern = /(?<![#\p{L}\p{M}\p{Nd}_])#[\p{L}\p{Nd}_][\p{L}\p{M}\p{Nd}_]*/gu;

export function countGraphemes(text: string): number {
  let count = 0;
  const iterator = segmenter.segment(text)[Symbol.iterator]();
  while (!iterator.next().done) count++;
  return count;
}

export function extractHashtags(text: string): string[] {
  return (
    text
      .normalize('NFC')
      .replace(/https?:\/\/\S+/gi, ' ')
      .match(hashtagPattern) ?? []
  );
}

export function publishedFields(
  platform: NetworkId,
  draft: DraftOutput,
): { field: string; text: string }[] {
  const suffix = draft.hashtags.length ? '\n\n' + draft.hashtags.join(' ') : '';
  switch (draft.kind) {
    case 'text':
      return [{ field: 'text', text: draft.text + suffix }];
    case 'thread':
      return draft.posts.map((text, index) => ({
        field: 'posts.' + index,
        text: index === draft.posts.length - 1 ? text + suffix : text,
      }));
    case 'video':
      if (platform === 'youtube') {
        return [
          { field: 'title', text: draft.title },
          { field: 'description', text: draft.caption + suffix },
        ];
      }
      return [{ field: 'caption', text: draft.caption + suffix }];
    case 'carousel':
      return [{ field: 'caption', text: draft.caption + suffix }];
  }
}

export function countHashtags(platform: NetworkId, draft: DraftOutput): number {
  return publishedFields(platform, draft).reduce(
    (total, { text }) => total + extractHashtags(text).length,
    0,
  );
}

export function taskByteSize(task: ContentTask): number {
  return jsonByteSize(task);
}

export function jsonByteSize(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).length;
}

export function truncateGraphemes(text: string, max: number, maxUnits = Infinity): string {
  let count = 0;
  let cut = 0;
  for (const { index, segment } of segmenter.segment(text)) {
    if (count === max || index + segment.length > maxUnits)
      return text.slice(0, cut).trimEnd() + '…';
    count++;
    if (count < max && index + segment.length < maxUnits) cut = index + segment.length;
  }
  return text;
}
