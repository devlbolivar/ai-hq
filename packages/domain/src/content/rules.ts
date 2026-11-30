import type { ContentFormat, NetworkId } from '../brand/types';
import { countGraphemes, countHashtags, publishedFields } from './text';
import type { DraftOutput, PlatformRule, Violation } from './types';

const instagramPhotoRatios = ['4:5', '1:1', '16:9'] as const;
const youtubeShortRatios = ['9:16', '4:5', '1:1'] as const;
const instagramCaption = { textMax: [{ field: 'caption', max: 2200 }], hashtagsMax: 5 } as const;
const youtubeVideo = {
  textMax: [
    { field: 'title', max: 100 },
    { field: 'description', max: 5000 },
  ],
  hashtagsMax: 60,
} as const;
const linkedinCaption = { textMax: [{ field: 'caption', max: 3000 }] } as const;

export const PLATFORM_RULES: Readonly<
  Record<NetworkId, Partial<Record<ContentFormat, PlatformRule>>>
> = {
  instagram: {
    reel: {
      ...instagramCaption,
      durationMaxSec: 1200,
      aspectRatios: ['9:16', ...instagramPhotoRatios],
    },
    carousel: {
      ...instagramCaption,
      slides: { min: 2, max: 20 },
      aspectRatios: instagramPhotoRatios,
    },
    story: { durationMaxSec: 60 },
    post: { ...instagramCaption, aspectRatios: instagramPhotoRatios },
  },
  tiktok: {
    short: { textMax: [{ field: 'caption', max: 4000 }], durationMaxSec: 3600 },
    carousel: { textMax: [{ field: 'caption', max: 4000 }], slides: { min: 2, max: 35 } },
  },
  youtube: {
    video: { ...youtubeVideo, durationMaxSec: 43_200 },
    short: { ...youtubeVideo, durationMaxSec: 180, aspectRatios: youtubeShortRatios },
    post: {},
  },
  linkedin: {
    post: { textMax: [{ field: 'text', max: 3000 }] },
    carousel: { ...linkedinCaption, slides: { min: 2, max: 300 } },
    video: { ...linkedinCaption, durationMaxSec: 900 },
  },
  x: {
    post: { textMax: [{ field: 'text', max: 280 }] },
    thread: { textMax: [{ field: 'post', max: 280 }], posts: { min: 2, max: 25 } },
    video: { textMax: [{ field: 'caption', max: 280 }], durationMaxSec: 140 },
  },
};

export function checkDraft(
  platform: NetworkId,
  format: ContentFormat,
  draft: DraftOutput,
): Violation[] {
  const limits = PLATFORM_RULES[platform][format];
  if (!limits) return [];

  const violations: Violation[] = [];
  const fields = publishedFields(platform, draft);
  for (const { field, max } of limits.textMax ?? []) {
    // Instagram calls the published text of a Post its caption.
    const publishedField = field === 'caption' && draft.kind === 'text' ? 'text' : field;
    for (const entry of fields) {
      if (field === 'post' ? !entry.field.startsWith('posts.') : entry.field !== publishedField)
        continue;
      const actual = countGraphemes(entry.text);
      if (actual > max)
        violations.push({
          rule: 'text_length',
          field: field === 'post' ? entry.field : field,
          actual,
          limit: max,
          message: `El texto supera el máximo de ${max} caracteres.`,
        });
    }
  }

  if (limits.hashtagsMax !== undefined) {
    const actual = countHashtags(platform, draft);
    if (actual > limits.hashtagsMax)
      violations.push({
        rule: 'hashtags',
        field: 'hashtags',
        actual,
        limit: limits.hashtagsMax,
        message: `El máximo es de ${limits.hashtagsMax} hashtags.`,
      });
  }

  if (
    draft.kind === 'video' &&
    limits.durationMaxSec !== undefined &&
    draft.durationSec > limits.durationMaxSec
  ) {
    violations.push({
      rule: 'duration',
      field: 'durationSec',
      actual: draft.durationSec,
      limit: limits.durationMaxSec,
      message: `La duración máxima es de ${limits.durationMaxSec} segundos.`,
    });
  }

  const counts = {
    slides: draft.kind === 'carousel' ? draft.slides.length : undefined,
    posts: draft.kind === 'thread' ? draft.posts.length : undefined,
  };
  for (const field of ['slides', 'posts'] as const) {
    const range = limits[field];
    const actual = counts[field];
    if (!range || actual === undefined) continue;
    if (actual < range.min || actual > range.max)
      violations.push({
        rule: field,
        field,
        actual,
        limit: `${range.min}–${range.max}`,
        message: `Se requieren entre ${range.min} y ${range.max} ${field === 'slides' ? 'diapositivas' : 'publicaciones'}.`,
      });
  }

  if (
    'aspectRatio' in draft &&
    draft.aspectRatio !== null &&
    limits.aspectRatios &&
    !limits.aspectRatios.includes(draft.aspectRatio)
  ) {
    const limit = limits.aspectRatios.join(', ');
    violations.push({
      rule: 'aspect_ratio',
      field: 'aspectRatio',
      actual: draft.aspectRatio,
      limit,
      message: `Las proporciones permitidas son ${limit}.`,
    });
  }
  return violations;
}
