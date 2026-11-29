import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ASPECT_RATIO,
  DRAFT_KIND,
  DRAFT_LIMITS,
  DRAFT_MAX_BYTES,
  PRIORITIES,
  PRIORITY_LABELS,
  STATUS_LABELS,
  TASK_LIMITS,
  TASK_MAX_BYTES,
  TASK_STATUSES,
  VERSION_RESERVE_BYTES,
} from '../../src/content/catalog';

describe('content catalog', () => {
  it('defines ordered columns and Spanish status and priority labels', () => {
    expect(TASK_STATUSES).toEqual([
      'idea',
      'brief',
      'drafting',
      'review',
      'approved',
      'scheduled',
      'published',
      'rejected',
    ]);
    expect(STATUS_LABELS).toEqual({
      idea: 'Idea',
      brief: 'Brief',
      drafting: 'Redactando',
      review: 'En revisión',
      approved: 'Aprobada',
      scheduled: 'Programada',
      published: 'Publicada',
      rejected: 'Rechazada',
    });
    expect(PRIORITIES).toEqual(['high', 'med', 'low']);
    expect(PRIORITY_LABELS).toEqual({ high: 'Alta', med: 'Media', low: 'Baja' });
  });

  it('defines structural limits and UTF-8 byte budgets', () => {
    expect(TASK_MAX_BYTES).toBe(153_600);
    expect(DRAFT_MAX_BYTES).toBe(49_152);
    expect(VERSION_RESERVE_BYTES).toBe(81_920);
    expect(TASK_LIMITS).toEqual({
      title: 120,
      brief: 2000,
      tags: 10,
      tag: 30,
      feedback: 1000,
      note: 1000,
      url: 2048,
      versions: 20,
      tasks: 200,
      taskBytes: 153_600,
    });
    expect(DRAFT_LIMITS).toEqual({
      text: 6000,
      caption: 6000,
      post: 1000,
      posts: 50,
      title: 200,
      hook: 300,
      cta: 300,
      beat: 500,
      beats: 20,
      slideTitle: 120,
      slideBody: 600,
      slides: 400,
      hashtag: 100,
      hashtags: 80,
      durationSec: 86_400,
      total: 12_000,
      notes: 6,
      note: 1200,
      notesBytes: 12_288,
    });
  });

  it('defines the draft kind and default aspect ratio for every format', () => {
    expect(DRAFT_KIND).toEqual({
      reel: 'video',
      carousel: 'carousel',
      story: 'video',
      post: 'text',
      short: 'video',
      video: 'video',
      thread: 'thread',
    });
    expect(DEFAULT_ASPECT_RATIO).toEqual({
      reel: '9:16',
      carousel: '1:1',
      story: '9:16',
      post: null,
      short: '9:16',
      video: '16:9',
      thread: null,
    });
  });
});
