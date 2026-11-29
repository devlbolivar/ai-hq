import { NETWORKS } from './catalog';
import type { BrandKit, NetworkProfile } from './types';
import { validateBrandKit } from './validate';

export function normalizeHandle(raw: string): string {
  const handle = raw.trim();
  return !handle || handle.startsWith('@') ? handle : '@' + handle;
}

function trimList<T extends string>(items: readonly T[]): readonly T[] {
  // Validation ensures each remaining trimmed catalog ID belongs to its declared type.
  return items.map((item) => item.trim() as T).filter(Boolean);
}

function normalizeProfile(profile: NetworkProfile): NetworkProfile {
  return {
    active: profile.active,
    handle: normalizeHandle(profile.handle),
    objective: (profile.objective?.trim() ?? null) as NetworkProfile['objective'],
    frequency: profile.frequency,
    formats: trimList(profile.formats),
  };
}

export function normalizeBrandKit(kit: BrandKit): BrandKit {
  const networks = Object.fromEntries(
    NETWORKS.map(({ id }) => [id, normalizeProfile(kit.networks[id])]),
  ) as BrandKit['networks'];

  return {
    niche: kit.niche.trim(),
    audience: kit.audience.trim(),
    voice: {
      description: kit.voice.description.trim(),
      doExamples: trimList(kit.voice.doExamples),
      dontExamples: trimList(kit.voice.dontExamples),
    },
    pillars: trimList(kit.pillars),
    ctas: trimList(kit.ctas),
    bannedWords: trimList(kit.bannedWords),
    links: kit.links
      .map(({ url, label }) => ({ url: url.trim(), label: label.trim() }))
      .filter(({ url, label }) => url || label),
    languages: trimList(kit.languages),
    networks,
  };
}

// The wire shape is JSON. Array indices are ordered, while object keys may arrive in any order.
function equalJson(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (left === null || right === null || typeof left !== 'object' || typeof right !== 'object') {
    return false;
  }
  if (Array.isArray(left) !== Array.isArray(right)) return false;
  const entries = Object.entries(left);
  const other = right as Readonly<Record<string, unknown>>;
  return (
    entries.length === Object.keys(other).length &&
    entries.every(([key, value]) => Object.hasOwn(other, key) && equalJson(value, other[key]))
  );
}

export function isCanonical(kit: BrandKit): boolean {
  return validateBrandKit(kit).length === 0 && equalJson(kit, normalizeBrandKit(kit));
}
