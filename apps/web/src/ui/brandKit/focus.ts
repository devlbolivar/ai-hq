import type { BrandKit, FieldRef } from '@ai-hq/domain';

/** `data-field` of the control that receives the focus for a missing field (FR-015). */
export function fieldTarget(ref: FieldRef, kit: BrandKit): string {
  if ('brand' in ref) {
    const list: Partial<Record<string, readonly unknown[]>> = {
      'voice.doExamples': kit.voice.doExamples,
      'voice.dontExamples': kit.voice.dontExamples,
      pillars: kit.pillars,
      ctas: kit.ctas,
      languages: kit.languages,
    };
    const items = list[ref.brand];
    if (items === undefined) return ref.brand;
    if (ref.brand === 'languages') return 'languages.add';
    return items.length > 0 ? `${ref.brand}.0` : `${ref.brand}.add`;
  }
  return `networks.${ref.network}.${ref.field}`;
}

/** Focuses the control of `key`, or of its closest parent path ("networks.x.formats.0" → formats). */
export function focusField(root: HTMLElement | null, key: string) {
  const parts = key.split('.');
  for (let n = parts.length; n > 0; n--) {
    const prefix = parts.slice(0, n).join('.');
    // A list path ("languages") focuses its add control or first item.
    for (const candidate of [prefix, `${prefix}.add`, `${prefix}.0`]) {
      const target = root?.querySelector<HTMLElement>(`[data-field="${candidate}"]`);
      if (target) {
        target.focus();
        return;
      }
    }
  }
}
