import { describe, expect, it } from 'vitest';
import { ZERO_INVENTION_RULE } from '../../src/agents/prompt';
import { EMPTY_BRAND_KIT } from '../../src/brand/catalog';
import type { BrandKit, IssuePath, NetworkId, NetworkProfile } from '../../src/brand/types';
import { bannedWordWarnings, urlKey, validateBrandKit } from '../../src/brand/validate';

const empty = EMPTY_BRAND_KIT;
const withNetwork = (id: NetworkId, profile: Partial<NetworkProfile>): BrandKit => ({
  ...empty,
  networks: { ...empty.networks, [id]: { ...empty.networks[id], ...profile } },
});
const issues = (kit: BrandKit) => validateBrandKit(kit).map(({ path, code }) => [path, code]);

describe('validateBrandKit', () => {
  it('accepts an empty kit and ignores blank list items', () => {
    expect(
      validateBrandKit({
        ...empty,
        niche: ' ',
        pillars: [' ', ''],
        links: [{ url: ' ', label: '' }],
        languages: [' ' as BrandKit['languages'][number]],
      }),
    ).toEqual([]);
  });

  const lengthCases: readonly [IssuePath, number, (value: string) => BrandKit][] = [
    [['niche'], 120, (niche) => ({ ...empty, niche })],
    [['audience'], 500, (audience) => ({ ...empty, audience })],
    [
      ['voice', 'description'],
      500,
      (description) => ({ ...empty, voice: { ...empty.voice, description } }),
    ],
    [
      ['voice', 'doExamples', 0],
      280,
      (value) => ({ ...empty, voice: { ...empty.voice, doExamples: [value] } }),
    ],
    [
      ['voice', 'dontExamples', 0],
      280,
      (value) => ({ ...empty, voice: { ...empty.voice, dontExamples: [value] } }),
    ],
    [['pillars', 0], 60, (value) => ({ ...empty, pillars: [value] })],
    [['ctas', 0], 120, (value) => ({ ...empty, ctas: [value] })],
    [['bannedWords', 0], 40, (value) => ({ ...empty, bannedWords: [value] })],
    [['links', 0, 'label'], 60, (label) => ({ ...empty, links: [{ url: 'https://a.es', label }] })],
  ];
  it.each(lengthCases)('measures %j in trimmed UTF-16 units', (path, max, kit) => {
    const edge = '😀'.repeat(max / 2);
    expect(issues(kit(' ' + edge + ' '))).toEqual([]);
    expect(issues(kit(edge + 'a'))).toEqual([[path, 'too_long']]);
  });

  it('measures a trimmed link address at the 2048-unit boundary', () => {
    const prefix = 'https://a.es/';
    const url = prefix + 'a'.repeat(2048 - prefix.length);
    expect(issues({ ...empty, links: [{ url: ' ' + url + ' ', label: '' }] })).toEqual([]);
    expect(issues({ ...empty, links: [{ url: url + 'a', label: '' }] })).toEqual([
      [['links', 0, 'url'], 'too_long'],
    ]);
  });

  const listCases: readonly [IssuePath, number, (items: string[]) => BrandKit][] = [
    [
      ['voice', 'doExamples'],
      10,
      (doExamples) => ({ ...empty, voice: { ...empty.voice, doExamples } }),
    ],
    [
      ['voice', 'dontExamples'],
      10,
      (dontExamples) => ({ ...empty, voice: { ...empty.voice, dontExamples } }),
    ],
    [['pillars'], 8, (pillars) => ({ ...empty, pillars })],
    [['ctas'], 10, (ctas) => ({ ...empty, ctas })],
    [['bannedWords'], 50, (bannedWords) => ({ ...empty, bannedWords })],
    [
      ['links'],
      10,
      (items) => ({
        ...empty,
        links: items.map((item) => ({ url: item ? 'https://a.es/' + item : '', label: ' ' })),
      }),
    ],
  ];
  it.each(listCases)('counts only nonblank entries in %j', (path, max, kit) => {
    const items = ['', ...Array.from({ length: max }, (_, index) => 'tema-' + index)];
    expect(issues(kit(items))).toEqual([]);
    expect(issues(kit([...items, 'otro']))).toEqual([[path, 'too_many']]);
  });

  it('checks language count, duplicates and unknown catalog IDs', () => {
    const languages = ['es', 'en', 'pt', 'fr', 'de', 'it'] as const;
    expect(issues({ ...empty, languages })).toEqual([]);
    expect(issues({ ...empty, languages: [...languages, 'es'] })).toEqual([
      [['languages'], 'too_many'],
      [['languages', 6], 'duplicate'],
    ]);
    expect(issues({ ...empty, languages: ['ru' as 'es'] })).toEqual([
      [['languages', 0], 'unknown_language'],
    ]);
  });

  it.each([
    ['instagram', 30],
    ['tiktok', 24],
    ['youtube', 30],
    ['linkedin', 100],
    ['x', 15],
  ] as const)('applies the %s handle limit to active and inactive profiles', (id, max) => {
    expect(issues(withNetwork(id, { handle: ' ' + 'a'.repeat(max) + ' ' }))).toEqual([]);
    expect(issues(withNetwork(id, { active: true, handle: '@' + 'a'.repeat(max) }))).toEqual([]);
    expect(issues(withNetwork(id, { handle: 'a'.repeat(max + 1) }))).toEqual([
      [['networks', id, 'handle'], 'invalid_handle'],
    ]);
  });

  it.each(['@', '@@marca', '@.', '@___', 'mi marca', 'á', 'mi-marca'])(
    'rejects Instagram handle %s',
    (handle) => {
      expect(issues(withNetwork('instagram', { handle }))).toEqual([
        [['networks', 'instagram', 'handle'], 'invalid_handle'],
      ]);
    },
  );

  it('allows hyphens on LinkedIn and forbids dots on X', () => {
    expect(issues(withNetwork('linkedin', { handle: '@mi-marca.1' }))).toEqual([]);
    expect(issues(withNetwork('x', { handle: '@mi_marca1' }))).toEqual([]);
    expect(issues(withNetwork('x', { handle: '@mi.marca' }))).toEqual([
      [['networks', 'x', 'handle'], 'invalid_handle'],
    ]);
  });

  it.each([null, 1, 21])('accepts frequency %s', (frequency) => {
    expect(issues(withNetwork('x', { frequency }))).toEqual([]);
  });

  it.each([0, 22, 2.5, NaN, Infinity])(
    'rejects frequency %s even on an inactive network',
    (frequency) => {
      expect(issues(withNetwork('x', { frequency }))).toEqual([
        [['networks', 'x', 'frequency'], 'invalid_frequency'],
      ]);
    },
  );

  it('checks the objective and formats against their catalogs and limits', () => {
    const formats = ['reel', 'carousel', 'story', 'post'] as const;
    expect(issues(withNetwork('instagram', { objective: 'community', formats }))).toEqual([]);
    expect(
      issues(
        withNetwork('instagram', {
          objective: 'otro' as 'community',
          formats: [...formats, 'reel'],
        }),
      ),
    ).toEqual([
      [['networks', 'instagram', 'objective'], 'unknown_objective'],
      [['networks', 'instagram', 'formats'], 'too_many'],
      [['networks', 'instagram', 'formats', 4], 'duplicate'],
    ]);
    expect(issues(withNetwork('instagram', { formats: ['thread', 'otro' as 'post'] }))).toEqual([
      [['networks', 'instagram', 'formats', 0], 'format_not_in_network'],
      [['networks', 'instagram', 'formats', 1], 'format_not_in_network'],
    ]);
  });

  it.each([
    'HTTP://Ejemplo.COM:1/Ruta%2F?q=Mayúscula#Parte',
    'https://a-b.es:65535',
    'http://localhost:8080',
    'https://ejemplo.es?q=1',
    'https://ejemplo.es#parte',
  ])('accepts URL %s', (url) => {
    expect(issues({ ...empty, links: [{ url, label: '' }] })).toEqual([]);
  });

  it.each([
    'ejemplo.es',
    'ftp://a.es',
    'https://ejemplo',
    'https://a .es',
    'https://a.es/r uta',
    'https://a.es:0',
    'https://a.es:65536',
    'https://a.es:xyz',
    'https://a..es',
    'https://u@a.es',
    'https://á.es',
    'https://a.es:',
    '',
  ])('rejects URL %j on a nonblank link', (url) => {
    expect(
      validateBrandKit({
        ...empty,
        links: [
          { url: '', label: ' ' },
          { url, label: 'Sitio' },
        ],
      }),
    ).toEqual([
      {
        path: ['links', 1, 'url'],
        code: 'invalid_url',
        message:
          'Link 2: la dirección debe empezar por http:// o https:// e incluir un dominio válido.',
      },
    ]);
  });

  it('compares links only by URL key', () => {
    expect(
      issues({
        ...empty,
        links: [
          { url: '', label: '' },
          { url: ' HTTPS://A.es:443/A%2F ', label: 'Sitio' },
          { url: 'https://a.es:443/A%2F', label: 'Otro' },
          { url: 'https://a.es:443/a%2F', label: 'Sitio' },
          { url: 'https://a.es:443/A%2f', label: 'Sitio' },
          { url: 'https://a.es/A%2F', label: 'Sitio' },
        ],
      }),
    ).toEqual([[['links', 2, 'url'], 'duplicate']]);
  });

  it('reports all errors in form and index order with original paths', () => {
    const kit: BrandKit = {
      ...withNetwork('instagram', {
        handle: '@@m',
        objective: 'otro' as 'reach',
        frequency: 22,
        formats: ['thread', 'post', 'post'],
      }),
      niche: 'x'.repeat(121),
      audience: 'x'.repeat(501),
      voice: {
        description: 'x'.repeat(501),
        doExamples: ['Sí', ' sí '],
        dontExamples: ['No', 'NO'],
      },
      pillars: ['', 'Marca', ' marca ', 'MARCA'],
      ctas: ['Lee', 'lee'],
      bannedWords: ['MÁS', ' más '],
      links: [{ url: '', label: 'Link' }],
      languages: ['es', 'es', 'ru' as 'es'],
    };
    expect(issues(kit)).toEqual([
      [['niche'], 'too_long'],
      [['audience'], 'too_long'],
      [['voice', 'description'], 'too_long'],
      [['voice', 'doExamples', 1], 'duplicate'],
      [['voice', 'dontExamples', 1], 'duplicate'],
      [['pillars', 2], 'duplicate'],
      [['pillars', 3], 'duplicate'],
      [['ctas', 1], 'duplicate'],
      [['bannedWords', 1], 'duplicate'],
      [['links', 0, 'url'], 'invalid_url'],
      [['languages', 1], 'duplicate'],
      [['languages', 2], 'unknown_language'],
      [['networks', 'instagram', 'handle'], 'invalid_handle'],
      [['networks', 'instagram', 'objective'], 'unknown_objective'],
      [['networks', 'instagram', 'frequency'], 'invalid_frequency'],
      [['networks', 'instagram', 'formats', 0], 'format_not_in_network'],
      [['networks', 'instagram', 'formats', 2], 'duplicate'],
    ]);
    expect(validateBrandKit(kit).find((issue) => issue.path[0] === 'pillars')?.message).toContain(
      'Pilar 3: repetido',
    );
  });

  it('rejects the literal rule in every string position, collecting other issues first on the same path', () => {
    const rule = ZERO_INVENTION_RULE;
    const kit: BrandKit = {
      ...withNetwork('x', { handle: rule, objective: rule as 'reach', formats: [rule as 'post'] }),
      niche: rule,
      audience: rule,
      voice: { description: rule, doExamples: ['Antes ' + rule], dontExamples: [rule] },
      pillars: [rule],
      ctas: [rule],
      bannedWords: [rule],
      links: [{ url: rule, label: rule }],
      languages: [rule as 'es'],
    };
    const result = issues(kit);
    expect(result.slice(0, 2)).toEqual([
      [['niche'], 'too_long'],
      [['niche'], 'contains_zero_invention_rule'],
    ]);
    expect(
      result.filter(([, code]) => code === 'contains_zero_invention_rule').map(([path]) => path),
    ).toEqual([
      ['niche'],
      ['audience'],
      ['voice', 'description'],
      ['voice', 'doExamples', 0],
      ['voice', 'dontExamples', 0],
      ['pillars', 0],
      ['ctas', 0],
      ['bannedWords', 0],
      ['links', 0, 'url'],
      ['links', 0, 'label'],
      ['languages', 0],
      ['networks', 'x', 'handle'],
      ['networks', 'x', 'objective'],
      ['networks', 'x', 'formats', 0],
    ]);
    expect(issues({ ...empty, audience: rule.toUpperCase() })).toEqual([]);
  });
});

describe('urlKey', () => {
  it('preserves port spelling, path, percent escapes, query and fragment', () => {
    expect(urlKey(' HTTPS://Ejemplo.COM:0443/Ruta%2F?Query=ABC#Parte ')).toBe(
      'https://ejemplo.com:0443/Ruta%2F?Query=ABC#Parte',
    );
    expect(urlKey('HTTP://LOCALHOST')).toBe('http://localhost');
    expect(urlKey(' PAPEL ')).toBe('PAPEL');
    expect(urlKey('HTTPS://Ejemplo.COM:InvalidPort/Ruta')).toBe(
      'https://ejemplo.com:InvalidPort/Ruta',
    );
  });
});

describe('bannedWordWarnings', () => {
  it('matches whole terms in form and term order with case, accents and punctuation', () => {
    expect(
      bannedWordWarnings({
        ...empty,
        bannedWords: [' gratis ', 'CAFÉ', 'C++', ' sin costo ', ' '],
        voice: {
          description: 'Gratis',
          doExamples: ['', '¡C++! gratis, GRATIS. Café.'],
          dontExamples: ['gratis CAFÉ C++'],
        },
        pillars: ['gratisimo, pregratis, gratis_2, 2gratis, cafe, C++x', 'Es sin costo.'],
        ctas: ['Café, C++, gratis.'],
      }),
    ).toEqual([
      { path: ['voice', 'doExamples', 1], word: 'gratis' },
      { path: ['voice', 'doExamples', 1], word: 'CAFÉ' },
      { path: ['voice', 'doExamples', 1], word: 'C++' },
      { path: ['pillars', 1], word: 'sin costo' },
      { path: ['ctas', 0], word: 'gratis' },
      { path: ['ctas', 0], word: 'CAFÉ' },
      { path: ['ctas', 0], word: 'C++' },
    ]);
  });
});
