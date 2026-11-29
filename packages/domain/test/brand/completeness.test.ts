import { describe, expect, it } from 'vitest';
import { EMPTY_BRAND_KIT } from '../../src/brand/catalog';
import {
  evaluateCompleteness,
  firstMissingField,
  missingLabels,
} from '../../src/brand/completeness';
import type { BrandKit, NetworkProfile } from '../../src/brand/types';

const empty = EMPTY_BRAND_KIT;
const instagram: NetworkProfile = {
  active: true,
  handle: '@mi.marca',
  objective: 'community',
  frequency: 4,
  formats: ['reel'],
};
const kit: BrandKit = {
  ...empty,
  niche: 'Café',
  audience: 'Viajeros',
  voice: { description: 'Clara', doExamples: ['Vamos'], dontExamples: ['Vete'] },
  pillars: ['Origen'],
  ctas: ['Prueba'],
  languages: ['es'],
  networks: { ...empty.networks, instagram },
};

describe('evaluateCompleteness', () => {
  it('lists every required brand field in form order and starts all networks inactive', () => {
    const status = evaluateCompleteness(empty);
    expect(status).toEqual({
      brandComplete: false,
      complete: false,
      readyNetworks: [],
      missingBrand: [
        'niche',
        'audience',
        'voice.description',
        'voice.doExamples',
        'voice.dontExamples',
        'pillars',
        'ctas',
        'languages',
      ],
      networks: {
        instagram: { status: 'inactive' },
        tiktok: { status: 'inactive' },
        youtube: { status: 'inactive' },
        linkedin: { status: 'inactive' },
        x: { status: 'inactive' },
      },
    });
    expect(missingLabels(status)).toEqual([
      'Nicho',
      'Audiencia',
      'Voz y tono: descripción',
      'Voz y tono: ejemplos «sí»',
      'Voz y tono: ejemplos «no»',
      'Pilares de contenido',
      'CTAs',
      'Idiomas',
      'Activa al menos una red',
    ]);
    expect(firstMissingField(status)).toEqual({ brand: 'niche' });
  });

  it('treats blank and invalid draft values as missing while ignoring optional fields', () => {
    const status = evaluateCompleteness({
      ...kit,
      audience: '   ',
      niche: 'x'.repeat(121),
      pillars: ['', 'x'.repeat(61)],
      languages: ['ru' as 'es'],
      links: [{ url: 'a', label: '' }],
    });
    expect(status.missingBrand).toEqual(['niche', 'audience', 'pillars', 'languages']);
    expect(status.readyNetworks).toEqual(['instagram']);
    expect(missingLabels(status)).toEqual([
      'Nicho',
      'Audiencia',
      'Pilares de contenido',
      'Idiomas',
    ]);
  });

  it('accepts a list with one valid item unless it has a list-level error', () => {
    expect(
      evaluateCompleteness({
        ...kit,
        pillars: ['', 'x'.repeat(61), ' Origen ', 'origen'],
      }).complete,
    ).toBe(true);
    expect(
      evaluateCompleteness({
        ...kit,
        pillars: Array.from({ length: 9 }, (_, index) => 'Pilar ' + index),
      }).missingBrand,
    ).toEqual(['pillars']);
  });

  it('keeps each active or inactive network independent', () => {
    const status = evaluateCompleteness({
      ...kit,
      networks: {
        ...kit.networks,
        tiktok: { ...instagram, frequency: 22, formats: ['short'] },
        youtube: { ...empty.networks.youtube, active: true },
        linkedin: { ...instagram, active: false, formats: ['post'] },
        x: { ...instagram, handle: 'Marca', formats: ['thread', 'reel'] },
      },
    });
    expect(status.networks).toEqual({
      instagram: { status: 'ready' },
      tiktok: { status: 'unavailable', missing: ['frequency'] },
      youtube: { status: 'unavailable', missing: ['handle', 'objective', 'frequency', 'formats'] },
      linkedin: { status: 'inactive' },
      x: { status: 'ready' },
    });
    expect(status.readyNetworks).toEqual(['instagram', 'x']);
    expect(status.complete).toBe(true);
    expect(missingLabels(status)).toEqual([]);
    expect(firstMissingField(status)).toBeNull();
  });

  it('lists gaps across active networks when none is ready and focuses the first gap', () => {
    const status = evaluateCompleteness({
      ...kit,
      networks: {
        ...empty.networks,
        tiktok: { ...instagram, handle: '@@marca', objective: 'otro' as 'reach', formats: [] },
        x: { ...instagram, handle: '@marca', frequency: 0, formats: ['reel'] },
      },
    });
    expect(status.brandComplete).toBe(true);
    expect(status.complete).toBe(false);
    expect(missingLabels(status)).toEqual([
      'TikTok: handle',
      'TikTok: objetivo',
      'TikTok: formatos preferidos',
      'X: publicaciones por semana',
      'X: formatos preferidos',
    ]);
    expect(firstMissingField(status)).toEqual({ network: 'tiktok', field: 'handle' });
  });

  it('asks to activate a network and focuses the Instagram toggle', () => {
    const status = evaluateCompleteness({ ...kit, networks: empty.networks });
    expect(status.brandComplete).toBe(true);
    expect(status.complete).toBe(false);
    expect(missingLabels(status)).toEqual(['Activa al menos una red']);
    expect(firstMissingField(status)).toEqual({ network: 'instagram', field: 'active' });
  });
});
