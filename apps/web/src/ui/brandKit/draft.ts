import {
  BRAND_LIMITS,
  NETWORK_FORMATS,
  NETWORKS,
  type BrandKit,
  type ContentFormat,
  type LanguageId,
  type Link,
  type NetworkId,
  type NetworkProfile,
} from '@ai-hq/domain';

/**
 * Local state of the brand kit form (research R7, data-model "Borrador"): the unnormalized kit the
 * user is editing, the frequency text of each network and the saved kit it started from.
 */
export interface DraftState {
  readonly kit: BrandKit;
  readonly frequencyText: Readonly<Record<NetworkId, string>>;
  readonly saved: BrandKit;
}

export type TextField = 'niche' | 'audience' | 'voice.description';
export type TextList =
  'voice.doExamples' | 'voice.dontExamples' | 'pillars' | 'ctas' | 'bannedWords';
export type AnyList = TextList | 'links' | 'languages';

export type DraftAction =
  | { readonly type: 'hydrate'; readonly kit: BrandKit }
  /** A save of `submitted` finished: edits made meanwhile are kept (they stay unsaved). */
  | { readonly type: 'saved'; readonly submitted: BrandKit; readonly kit: BrandKit }
  | { readonly type: 'setText'; readonly field: TextField; readonly value: string }
  | {
      readonly type: 'setItem';
      readonly list: TextList;
      readonly index: number;
      readonly value: string;
    }
  | { readonly type: 'addItem'; readonly list: TextList | 'links' }
  | { readonly type: 'removeItem'; readonly list: AnyList; readonly index: number }
  | {
      readonly type: 'moveItem';
      readonly list: AnyList;
      readonly index: number;
      readonly delta: -1 | 1;
    }
  | {
      readonly type: 'setLink';
      readonly index: number;
      readonly part: keyof Link;
      readonly value: string;
    }
  | { readonly type: 'addLanguage'; readonly language: LanguageId }
  | {
      readonly type: 'setNetwork';
      readonly network: NetworkId;
      readonly patch: Partial<Pick<NetworkProfile, 'active' | 'handle' | 'objective'>>;
    }
  | { readonly type: 'setFrequency'; readonly network: NetworkId; readonly text: string }
  | { readonly type: 'toggleFormat'; readonly network: NetworkId; readonly format: ContentFormat };

/** Maximum number of items of each list (FR-006). */
export const LIST_MAX: Readonly<Record<AnyList, number>> = {
  'voice.doExamples': BRAND_LIMITS.examples,
  'voice.dontExamples': BRAND_LIMITS.examples,
  pillars: BRAND_LIMITS.pillars,
  ctas: BRAND_LIMITS.ctas,
  bannedWords: BRAND_LIMITS.bannedWords,
  links: BRAND_LIMITS.links,
  languages: BRAND_LIMITS.languages,
};

function frequencyTexts(kit: BrandKit): Record<NetworkId, string> {
  return Object.fromEntries(
    NETWORKS.map(({ id }) => [id, kit.networks[id].frequency?.toString() ?? '']),
  ) as Record<NetworkId, string>;
}

export function initDraft(saved: BrandKit): DraftState {
  return { kit: saved, frequencyText: frequencyTexts(saved), saved };
}

/** The kit the form sends and validates. */
export function draftKit(state: DraftState): BrandKit {
  return state.kit;
}

function equal(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function isDirty(state: DraftState): boolean {
  return !equal(state.kit, state.saved);
}

/** Items of any list of the kit. */
export function listItems(kit: BrandKit, list: AnyList): readonly unknown[] {
  if (list === 'voice.doExamples') return kit.voice.doExamples;
  if (list === 'voice.dontExamples') return kit.voice.dontExamples;
  return kit[list];
}

function withList(kit: BrandKit, list: AnyList, items: readonly unknown[]): BrandKit {
  if (list === 'voice.doExamples')
    return { ...kit, voice: { ...kit.voice, doExamples: items as string[] } };
  if (list === 'voice.dontExamples')
    return { ...kit, voice: { ...kit.voice, dontExamples: items as string[] } };
  return { ...kit, [list]: items };
}

function moved<T>(items: readonly T[], index: number, delta: -1 | 1): readonly T[] {
  const target = index + delta;
  if (index < 0 || index >= items.length || target < 0 || target >= items.length) return items;
  const next = [...items];
  [next[index], next[target]] = [next[target] as T, next[index] as T];
  return next;
}

function withNetwork(kit: BrandKit, network: NetworkId, patch: Partial<NetworkProfile>): BrandKit {
  return {
    ...kit,
    networks: { ...kit.networks, [network]: { ...kit.networks[network], ...patch } },
  };
}

function reduceKit(kit: BrandKit, action: DraftAction): BrandKit {
  switch (action.type) {
    case 'setText':
      if (action.field === 'voice.description') {
        return { ...kit, voice: { ...kit.voice, description: action.value } };
      }
      return { ...kit, [action.field]: action.value };
    case 'setItem': {
      const items = listItems(kit, action.list).map((item, i) =>
        i === action.index ? action.value : item,
      );
      return withList(kit, action.list, items);
    }
    case 'addItem': {
      const items = listItems(kit, action.list);
      if (items.length >= LIST_MAX[action.list]) return kit;
      const empty: string | Link = action.list === 'links' ? { url: '', label: '' } : '';
      return withList(kit, action.list, [...items, empty]);
    }
    case 'removeItem':
      return withList(
        kit,
        action.list,
        listItems(kit, action.list).filter((_, i) => i !== action.index),
      );
    case 'moveItem':
      return withList(
        kit,
        action.list,
        moved(listItems(kit, action.list), action.index, action.delta),
      );
    case 'setLink':
      return {
        ...kit,
        links: kit.links.map((link, i) =>
          i === action.index ? { ...link, [action.part]: action.value } : link,
        ),
      };
    case 'addLanguage':
      if (kit.languages.includes(action.language) || kit.languages.length >= LIST_MAX.languages)
        return kit;
      return { ...kit, languages: [...kit.languages, action.language] };
    case 'setNetwork':
      return withNetwork(kit, action.network, action.patch);
    case 'setFrequency':
      // '' means "not filled"; any other text goes to validation as a number (2.5 is rejected there).
      return withNetwork(kit, action.network, {
        frequency: action.text.trim() === '' ? null : Number(action.text),
      });
    case 'toggleFormat': {
      const selected = kit.networks[action.network].formats;
      const on = !selected.includes(action.format);
      const formats = NETWORK_FORMATS[action.network].filter((format) =>
        format === action.format ? on : selected.includes(format),
      );
      return withNetwork(kit, action.network, { formats });
    }
    case 'hydrate':
    case 'saved':
      return action.kit;
  }
}

export function draftReducer(state: DraftState, action: DraftAction): DraftState {
  if (action.type === 'hydrate') return initDraft(action.kit);
  if (action.type === 'saved') {
    return state.kit === action.submitted ? initDraft(action.kit) : { ...state, saved: action.kit };
  }
  const kit = reduceKit(state.kit, action);
  const frequencyText =
    action.type === 'setFrequency'
      ? { ...state.frequencyText, [action.network]: action.text }
      : state.frequencyText;
  return kit === state.kit && frequencyText === state.frequencyText
    ? state
    : { ...state, kit, frequencyText };
}
