import { describe, expect, it } from 'vitest';
import {
  BRAND_LIMITS,
  EMPTY_BRAND_KIT,
  FORMAT_LABELS,
  LANGUAGES,
  NETWORK_FORMATS,
  NETWORKS,
  OBJECTIVES,
} from '../../src/brand/catalog';

describe('brand catalog', () => {
  it('lists networks in form order with their handle limits', () => {
    expect(NETWORKS).toEqual([
      { id: 'instagram', name: 'Instagram', handleMax: 30 },
      { id: 'tiktok', name: 'TikTok', handleMax: 24 },
      { id: 'youtube', name: 'YouTube', handleMax: 30 },
      { id: 'linkedin', name: 'LinkedIn', handleMax: 100 },
      { id: 'x', name: 'X', handleMax: 15 },
    ]);
  });

  it('defines the formats of each network and their labels', () => {
    expect(NETWORK_FORMATS).toEqual({
      instagram: ['reel', 'carousel', 'story', 'post'],
      tiktok: ['short', 'carousel'],
      youtube: ['video', 'short', 'post'],
      linkedin: ['post', 'carousel', 'video'],
      x: ['post', 'thread', 'video'],
    });
    expect(FORMAT_LABELS).toEqual({
      reel: 'Reel',
      carousel: 'Carrusel',
      story: 'Story',
      post: 'Post',
      short: 'Short',
      video: 'Video',
      thread: 'Hilo',
    });
  });

  it('defines the language and objective catalogs', () => {
    expect(LANGUAGES).toEqual([
      { id: 'es', name: 'Español' },
      { id: 'en', name: 'Inglés' },
      { id: 'pt', name: 'Portugués' },
      { id: 'fr', name: 'Francés' },
      { id: 'de', name: 'Alemán' },
      { id: 'it', name: 'Italiano' },
    ]);
    expect(OBJECTIVES).toEqual([
      { id: 'reach', name: 'Alcance' },
      { id: 'community', name: 'Comunidad' },
      { id: 'traffic', name: 'Tráfico' },
      { id: 'leads', name: 'Leads' },
      { id: 'sales', name: 'Ventas' },
      { id: 'authority', name: 'Autoridad' },
    ]);
  });

  it('defines all form limits', () => {
    expect(BRAND_LIMITS).toEqual({
      niche: 120,
      audience: 500,
      voiceDescription: 500,
      example: 280,
      examples: 10,
      pillar: 60,
      pillars: 8,
      cta: 120,
      ctas: 10,
      bannedWord: 40,
      bannedWords: 50,
      linkUrl: 2048,
      linkLabel: 60,
      links: 10,
      languages: 6,
      frequencyMin: 1,
      frequencyMax: 21,
    });
  });

  it('provides an empty kit with five inactive profiles', () => {
    const profile = { active: false, handle: '', objective: null, frequency: null, formats: [] };
    expect(EMPTY_BRAND_KIT).toEqual({
      niche: '',
      audience: '',
      voice: { description: '', doExamples: [], dontExamples: [] },
      pillars: [],
      ctas: [],
      bannedWords: [],
      links: [],
      languages: [],
      networks: {
        instagram: profile,
        tiktok: profile,
        youtube: profile,
        linkedin: profile,
        x: profile,
      },
    });
  });
});
