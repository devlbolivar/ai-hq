import { describe, expect, it } from 'vitest';
import { BRAND_LIMITS, EMPTY_BRAND_KIT, type BrandKit } from '@ai-hq/domain';
import {
  draftKit,
  draftReducer,
  initDraft,
  isDirty,
  type DraftAction,
  type DraftState,
} from '../../../src/ui/brandKit/draft';

const SAVED: BrandKit = {
  ...EMPTY_BRAND_KIT,
  niche: 'Cocina vegana',
  pillars: ['Recetas', 'Trucos'],
  links: [{ url: 'https://ejemplo.com', label: 'Web' }],
  languages: ['es'],
  networks: {
    ...EMPTY_BRAND_KIT.networks,
    instagram: {
      active: true,
      handle: '@mi.marca',
      objective: 'community',
      frequency: 4,
      formats: ['reel', 'carousel'],
    },
  },
};

const run = (state: DraftState, ...actions: DraftAction[]) => actions.reduce(draftReducer, state);

describe('brand kit draft reducer (FR-003, FR-017, data-model "Borrador")', () => {
  it('starts from the saved kit, not dirty', () => {
    const state = initDraft(SAVED);
    expect(draftKit(state)).toEqual(SAVED);
    expect(isDirty(state)).toBe(false);
  });

  it('sets the text fields without trimming (validation sees the raw text)', () => {
    const state = run(
      initDraft(EMPTY_BRAND_KIT),
      { type: 'setText', field: 'niche', value: ' Cocina ' },
      { type: 'setText', field: 'audience', value: 'Familias' },
      { type: 'setText', field: 'voice.description', value: 'Cercana' },
    );
    const kit = draftKit(state);
    expect(kit.niche).toBe(' Cocina ');
    expect(kit.audience).toBe('Familias');
    expect(kit.voice.description).toBe('Cercana');
    expect(isDirty(state)).toBe(true);
  });

  it('adds, edits, removes and moves text list items, keeping the order', () => {
    const state = run(
      initDraft(SAVED),
      { type: 'addItem', list: 'pillars' },
      { type: 'setItem', list: 'pillars', index: 2, value: 'Menús' },
      { type: 'moveItem', list: 'pillars', index: 2, delta: -1 },
      { type: 'removeItem', list: 'pillars', index: 0 },
      { type: 'addItem', list: 'voice.doExamples' },
      { type: 'setItem', list: 'voice.doExamples', index: 0, value: '¡Vamos!' },
    );
    expect(draftKit(state).pillars).toEqual(['Menús', 'Trucos']);
    expect(draftKit(state).voice.doExamples).toEqual(['¡Vamos!']);
  });

  it('ignores moves outside the list', () => {
    const state = run(
      initDraft(SAVED),
      { type: 'moveItem', list: 'pillars', index: 0, delta: -1 },
      { type: 'moveItem', list: 'pillars', index: 1, delta: 1 },
    );
    expect(draftKit(state).pillars).toEqual(['Recetas', 'Trucos']);
  });

  it.each([
    ['pillars', BRAND_LIMITS.pillars],
    ['ctas', BRAND_LIMITS.ctas],
    ['bannedWords', BRAND_LIMITS.bannedWords],
    ['voice.doExamples', BRAND_LIMITS.examples],
    ['voice.dontExamples', BRAND_LIMITS.examples],
    ['links', BRAND_LIMITS.links],
  ] as const)('does not add more %s than the maximum (%i)', (list, max) => {
    let state = initDraft(EMPTY_BRAND_KIT);
    for (let i = 0; i < max + 3; i++) state = draftReducer(state, { type: 'addItem', list });
    const kit = draftKit(state);
    const items =
      list === 'voice.doExamples'
        ? kit.voice.doExamples
        : list === 'voice.dontExamples'
          ? kit.voice.dontExamples
          : kit[list];
    expect(items).toHaveLength(max);
  });

  it('edits links by part and adds empty links', () => {
    const state = run(
      initDraft(SAVED),
      { type: 'addItem', list: 'links' },
      { type: 'setLink', index: 1, part: 'url', value: 'https://otra.com' },
      { type: 'setLink', index: 0, part: 'label', value: 'Tienda' },
      { type: 'moveItem', list: 'links', index: 1, delta: -1 },
    );
    expect(draftKit(state).links).toEqual([
      { url: 'https://otra.com', label: '' },
      { url: 'https://ejemplo.com', label: 'Tienda' },
    ]);
  });

  it('adds catalog languages once, up to the maximum, and reorders them', () => {
    const state = run(
      initDraft(SAVED),
      { type: 'addLanguage', language: 'en' },
      { type: 'addLanguage', language: 'en' },
      { type: 'moveItem', list: 'languages', index: 1, delta: -1 },
      { type: 'removeItem', list: 'languages', index: 1 },
    );
    expect(draftKit(state).languages).toEqual(['en']);
    let full = initDraft(EMPTY_BRAND_KIT);
    for (const language of ['es', 'en', 'pt', 'fr', 'de', 'it', 'es'] as const) {
      full = draftReducer(full, { type: 'addLanguage', language });
    }
    expect(draftKit(full).languages).toHaveLength(BRAND_LIMITS.languages);
  });

  it('turns the frequency text into null or a number (2.5 reaches validation)', () => {
    const base = initDraft(SAVED);
    const empty = draftReducer(base, { type: 'setFrequency', network: 'instagram', text: '' });
    expect(draftKit(empty).networks.instagram.frequency).toBeNull();
    expect(empty.frequencyText.instagram).toBe('');
    const decimal = draftReducer(base, { type: 'setFrequency', network: 'instagram', text: '2.5' });
    expect(draftKit(decimal).networks.instagram.frequency).toBe(2.5);
    const seven = draftReducer(base, { type: 'setFrequency', network: 'tiktok', text: '7' });
    expect(draftKit(seven).networks.tiktok.frequency).toBe(7);
    expect(base.frequencyText.instagram).toBe('4');
  });

  it('edits a network profile and keeps its data when deactivated (FR-009)', () => {
    const state = run(
      initDraft(SAVED),
      { type: 'setNetwork', network: 'instagram', patch: { active: false } },
      { type: 'setNetwork', network: 'tiktok', patch: { active: true, handle: 'mi.marca' } },
      { type: 'setNetwork', network: 'tiktok', patch: { objective: 'reach' } },
      { type: 'setNetwork', network: 'tiktok', patch: { objective: null } },
    );
    const kit = draftKit(state);
    expect(kit.networks.instagram).toEqual({ ...SAVED.networks.instagram, active: false });
    expect(kit.networks.tiktok).toMatchObject({
      active: true,
      handle: 'mi.marca',
      objective: null,
    });
  });

  it('toggles formats keeping the order of the network catalog', () => {
    const state = run(
      initDraft(SAVED),
      { type: 'toggleFormat', network: 'instagram', format: 'reel' },
      { type: 'toggleFormat', network: 'instagram', format: 'post' },
      { type: 'toggleFormat', network: 'instagram', format: 'reel' },
    );
    expect(draftKit(state).networks.instagram.formats).toEqual(['reel', 'carousel', 'post']);
  });

  it('is dirty only while it differs from the saved kit', () => {
    const edited = run(initDraft(SAVED), { type: 'setText', field: 'niche', value: 'Otra' });
    expect(isDirty(edited)).toBe(true);
    const back = draftReducer(edited, { type: 'setText', field: 'niche', value: 'Cocina vegana' });
    expect(isDirty(back)).toBe(false);
  });

  it('hydrate replaces both the draft and the saved kit', () => {
    const edited = run(initDraft(SAVED), { type: 'setText', field: 'niche', value: 'Otra' });
    const hydrated = draftReducer(edited, { type: 'hydrate', kit: EMPTY_BRAND_KIT });
    expect(draftKit(hydrated)).toEqual(EMPTY_BRAND_KIT);
    expect(isDirty(hydrated)).toBe(false);
    expect(hydrated.frequencyText.instagram).toBe('');
  });
});
