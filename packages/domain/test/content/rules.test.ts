import { expect, it } from 'vitest';
import { NETWORK_FORMATS, NETWORKS } from '../../src/brand/catalog';
import type { ContentFormat, NetworkId } from '../../src/brand/types';
import { DRAFT_KIND } from '../../src/content/catalog';
import { checkDraft, PLATFORM_RULES } from '../../src/content/rules';
import type { AspectRatio, DraftOutput, PlatformRule, Violation } from '../../src/content/types';

const text = (field: NonNullable<PlatformRule['textMax']>[number]['field'], max: number) => ({
  textMax: [{ field, max }],
});
const youtubeText = {
  textMax: [...text('title', 100).textMax, ...text('description', 5000).textMax],
};
const ratios = ['9:16', '4:5', '1:1', '16:9'] as const;
const photoRatios = ['4:5', '1:1', '16:9'] as const;
const expected: Record<NetworkId, Partial<Record<ContentFormat, PlatformRule>>> = {
  instagram: {
    reel: { ...text('caption', 2200), hashtagsMax: 5, durationMaxSec: 1200, aspectRatios: ratios },
    carousel: {
      ...text('caption', 2200),
      hashtagsMax: 5,
      slides: { min: 2, max: 20 },
      aspectRatios: photoRatios,
    },
    story: { durationMaxSec: 60 },
    post: { ...text('caption', 2200), hashtagsMax: 5, aspectRatios: photoRatios },
  },
  tiktok: {
    short: { ...text('caption', 4000), durationMaxSec: 3600 },
    carousel: { ...text('caption', 4000), slides: { min: 2, max: 35 } },
  },
  youtube: {
    video: { ...youtubeText, hashtagsMax: 60, durationMaxSec: 43_200 },
    short: {
      ...youtubeText,
      hashtagsMax: 60,
      durationMaxSec: 180,
      aspectRatios: ['9:16', '4:5', '1:1'],
    },
    post: {},
  },
  linkedin: {
    post: text('text', 3000),
    carousel: { ...text('caption', 3000), slides: { min: 2, max: 300 } },
    video: { ...text('caption', 3000), durationMaxSec: 900 },
  },
  x: {
    post: text('text', 280),
    thread: { ...text('post', 280), posts: { min: 2, max: 25 } },
    video: { ...text('caption', 280), durationMaxSec: 140 },
  },
};

function output(
  format: ContentFormat,
  options: {
    text?: string;
    title?: string;
    count?: number;
    hashtags?: number;
    duration?: number;
    ratio?: AspectRatio;
  } = {},
): DraftOutput {
  const {
    text = 'Hola',
    title = '',
    count = 2,
    hashtags = 0,
    duration = 1,
    ratio = '4:5',
  } = options;
  const common = { hashtags: Array.from({ length: hashtags }, () => '#a') };
  switch (DRAFT_KIND[format]) {
    case 'text':
      return { ...common, kind: 'text', text, aspectRatio: options.ratio ?? null };
    case 'thread':
      return {
        ...common,
        kind: 'thread',
        posts: Array.from({ length: count }, (_, i) => (i ? text : 'Hola')),
      };
    case 'carousel':
      return {
        ...common,
        kind: 'carousel',
        caption: text,
        aspectRatio: ratio,
        slides: Array.from({ length: count }, () => ({ title: '', body: '' })),
      };
    case 'video':
      return {
        ...common,
        kind: 'video',
        caption: text,
        aspectRatio: ratio,
        title,
        hook: 'Hola',
        beats: ['Hola'],
        cta: 'Lee más',
        durationSec: duration,
      };
  }
}

it('matches the approved platform rule table', () => {
  expect(PLATFORM_RULES).toEqual(expected);
});

it.each(NETWORKS.flatMap(({ id }) => NETWORK_FORMATS[id].map((format) => [id, format] as const)))(
  'enforces each present limit and omits absent rules on %s %s',
  (platform, format) => {
    const rule = expected[platform][format] ?? {};
    const check = (draft: DraftOutput, rule: Violation['rule']) =>
      checkDraft(platform, format, draft).filter((issue) => issue.rule === rule);
    function violation(
      rule: Violation['rule'],
      field: string,
      actual: number | string,
      limit: number | string,
    ) {
      return { rule, field, actual, limit, message: expect.stringMatching(/[a-záéíóú]/i) };
    }
    for (const { field, max } of rule.textMax ?? []) {
      const make = (n: number) =>
        output(format, { [field === 'title' ? 'title' : 'text']: 'á'.repeat(n) });
      expect(check(make(max), 'text_length')).toEqual([]);
      expect(check(make(max + 1), 'text_length')).toEqual([
        violation('text_length', field === 'post' ? 'posts.1' : field, max + 1, max),
      ]);
    }
    if (!rule.textMax)
      expect(check(output(format, { text: 'a'.repeat(6000) }), 'text_length')).toEqual([]);
    if (rule.hashtagsMax) {
      expect(check(output(format, { hashtags: rule.hashtagsMax }), 'hashtags')).toEqual([]);
      expect(check(output(format, { hashtags: rule.hashtagsMax + 1 }), 'hashtags')).toEqual([
        violation('hashtags', 'hashtags', rule.hashtagsMax + 1, rule.hashtagsMax),
      ]);
    } else expect(check(output(format, { hashtags: 80 }), 'hashtags')).toEqual([]);
    if (rule.durationMaxSec) {
      expect(check(output(format, { duration: rule.durationMaxSec }), 'duration')).toEqual([]);
      expect(check(output(format, { duration: rule.durationMaxSec + 1 }), 'duration')).toEqual([
        violation('duration', 'durationSec', rule.durationMaxSec + 1, rule.durationMaxSec),
      ]);
    } else expect(check(output(format, { duration: 86_400 }), 'duration')).toEqual([]);
    for (const field of ['slides', 'posts'] as const) {
      const range = rule[field];
      if (!range) {
        expect(check(output(format, { count: 400 }), field)).toEqual([]);
        continue;
      }
      for (const bound of [range.min, range.max])
        expect(check(output(format, { count: bound }), field)).toEqual([]);
      for (const actual of [range.min - 1, range.max + 1]) {
        expect(check(output(format, { count: actual }), field)).toEqual([
          violation(field, field, actual, `${range.min}–${range.max}`),
        ]);
      }
    }
    for (const ratio of ratios) {
      const allowed = rule.aspectRatios;
      expect(check(output(format, { ratio }), 'aspect_ratio')).toEqual(
        !allowed || allowed.includes(ratio)
          ? []
          : [violation('aspect_ratio', 'aspectRatio', ratio, allowed.join(', '))],
      );
    }
  },
);

it('measures published characters and reports violations in contract order', () => {
  expect(
    checkDraft('x', 'post', output('post', { text: 'a'.repeat(280), hashtags: 1 }))[0]?.actual,
  ).toBe(284);
  expect(
    checkDraft(
      'youtube',
      'short',
      output('short', {
        title: 'á'.repeat(101),
        text: 'a'.repeat(5001),
        hashtags: 61,
        duration: 181,
        ratio: '16:9',
      }),
    ).map(({ rule, field }) => [rule, field]),
  ).toEqual([
    ['text_length', 'title'],
    ['text_length', 'description'],
    ['hashtags', 'hashtags'],
    ['duration', 'durationSec'],
    ['aspect_ratio', 'aspectRatio'],
  ]);
  expect(
    checkDraft('x', 'thread', output('thread', { count: 4, text: 'a'.repeat(281) })).map(
      ({ field }) => field,
    ),
  ).toEqual(['posts.1', 'posts.2', 'posts.3']);
  expect(checkDraft('instagram', 'post', output('post'))).toEqual([]);
  expect(checkDraft('x', 'reel', output('reel', { duration: 86_400, hashtags: 80 }))).toEqual([]);
});
