import { NETWORKS } from './catalog';
import type {
  BrandKit,
  Completeness,
  FieldRef,
  IssuePath,
  MissingField,
  MissingNetworkField,
  NetworkId,
  NetworkStatus,
} from './types';
import { validateBrandKit } from './validate';

/** @internal Shared label for the office notice and the generation check. */
export const BRAND_FIELD_LABELS: Readonly<Record<MissingField, string>> = {
  niche: 'Nicho',
  audience: 'Audiencia',
  'voice.description': 'Voz y tono: descripción',
  'voice.doExamples': 'Voz y tono: ejemplos «sí»',
  'voice.dontExamples': 'Voz y tono: ejemplos «no»',
  pillars: 'Pilares de contenido',
  ctas: 'CTAs',
  languages: 'Idiomas',
};

/** @internal Shared label for the office notice and the generation check. */
export const NETWORK_FIELD_LABELS: Readonly<Record<MissingNetworkField, string>> = {
  handle: 'handle',
  objective: 'objetivo',
  frequency: 'publicaciones por semana',
  formats: 'formatos preferidos',
};

export function evaluateCompleteness(kit: BrandKit): Completeness {
  const errors = new Set(validateBrandKit(kit).map(({ path }) => JSON.stringify(path)));
  const hasError = (path: IssuePath): boolean => errors.has(JSON.stringify(path));
  const present = (path: IssuePath, value: string | number | null): boolean =>
    value !== null && (typeof value !== 'string' || value.trim() !== '') && !hasError(path);
  const listPresent = (path: IssuePath, items: readonly string[]): boolean =>
    !hasError(path) && items.some((item, index) => present([...path, index], item));

  const fields: readonly (readonly [MissingField, boolean])[] = [
    ['niche', present(['niche'], kit.niche)],
    ['audience', present(['audience'], kit.audience)],
    ['voice.description', present(['voice', 'description'], kit.voice.description)],
    ['voice.doExamples', listPresent(['voice', 'doExamples'], kit.voice.doExamples)],
    ['voice.dontExamples', listPresent(['voice', 'dontExamples'], kit.voice.dontExamples)],
    ['pillars', listPresent(['pillars'], kit.pillars)],
    ['ctas', listPresent(['ctas'], kit.ctas)],
    ['languages', listPresent(['languages'], kit.languages)],
  ];
  const missingBrand = fields.filter(([, filled]) => !filled).map(([field]) => field);

  function networkStatus(id: NetworkId): NetworkStatus {
    const { active, handle, objective, frequency, formats } = kit.networks[id];
    if (!active) return { status: 'inactive' };
    const path = ['networks', id];
    const missing: MissingNetworkField[] = [];
    if (!present([...path, 'handle'], handle)) missing.push('handle');
    if (!present([...path, 'objective'], objective)) missing.push('objective');
    if (!present([...path, 'frequency'], frequency)) missing.push('frequency');
    if (!listPresent([...path, 'formats'], formats)) missing.push('formats');
    return missing.length ? { status: 'unavailable', missing } : { status: 'ready' };
  }

  const networks = Object.fromEntries(
    NETWORKS.map(({ id }) => [id, networkStatus(id)]),
  ) as Completeness['networks'];
  const readyNetworks = NETWORKS.filter(({ id }) => networks[id].status === 'ready').map(
    ({ id }) => id,
  );
  const brandComplete = missingBrand.length === 0;
  return {
    brandComplete,
    missingBrand,
    networks,
    readyNetworks,
    complete: brandComplete && readyNetworks.length > 0,
  };
}

export function missingLabels(c: Completeness): readonly string[] {
  if (c.complete) return [];
  const labels = c.missingBrand.map((field) => BRAND_FIELD_LABELS[field]);
  if (c.readyNetworks.length) return labels;

  const networkLabels = NETWORKS.flatMap(({ id, name }) => {
    const network = c.networks[id];
    return network.status === 'unavailable'
      ? network.missing.map((field) => name + ': ' + NETWORK_FIELD_LABELS[field])
      : [];
  });
  return [...labels, ...(networkLabels.length ? networkLabels : ['Activa al menos una red'])];
}

export function firstMissingField(c: Completeness): FieldRef | null {
  if (c.complete) return null;
  const brand = c.missingBrand[0];
  if (brand) return { brand };

  for (const { id } of NETWORKS) {
    const network = c.networks[id];
    if (network.status === 'unavailable' && network.missing[0]) {
      return { network: id, field: network.missing[0] };
    }
  }
  return { network: 'instagram', field: 'active' };
}
