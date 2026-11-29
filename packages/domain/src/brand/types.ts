export type NetworkId = 'instagram' | 'tiktok' | 'youtube' | 'linkedin' | 'x';
export type ContentFormat = 'reel' | 'carousel' | 'story' | 'post' | 'short' | 'video' | 'thread';
export type LanguageId = 'es' | 'en' | 'pt' | 'fr' | 'de' | 'it';
export type Objective = 'reach' | 'community' | 'traffic' | 'leads' | 'sales' | 'authority';

export interface Link {
  readonly url: string;
  readonly label: string;
}

export interface VoiceAndTone {
  readonly description: string;
  readonly doExamples: readonly string[];
  readonly dontExamples: readonly string[];
}

export interface NetworkProfile {
  readonly active: boolean;
  readonly handle: string;
  readonly objective: Objective | null;
  readonly frequency: number | null;
  readonly formats: readonly ContentFormat[];
}

export interface BrandKit {
  readonly niche: string;
  readonly audience: string;
  readonly voice: VoiceAndTone;
  readonly pillars: readonly string[];
  readonly ctas: readonly string[];
  readonly bannedWords: readonly string[];
  readonly links: readonly Link[];
  readonly languages: readonly LanguageId[];
  readonly networks: Readonly<Record<NetworkId, NetworkProfile>>;
}

export type IssuePath = readonly (string | number)[];

export type IssueCode =
  | 'too_long'
  | 'too_many'
  | 'duplicate'
  | 'invalid_url'
  | 'invalid_handle'
  | 'invalid_frequency'
  | 'format_not_in_network'
  | 'unknown_language'
  | 'unknown_objective'
  | 'contains_zero_invention_rule';

export interface BrandKitIssue {
  readonly path: IssuePath;
  readonly code: IssueCode;
  readonly message: string;
}

export type MissingField =
  | 'niche'
  | 'audience'
  | 'voice.description'
  | 'voice.doExamples'
  | 'voice.dontExamples'
  | 'pillars'
  | 'ctas'
  | 'languages';

export type MissingNetworkField = 'handle' | 'objective' | 'frequency' | 'formats';

export type NetworkStatus =
  | { readonly status: 'inactive' }
  | { readonly status: 'ready' }
  | { readonly status: 'unavailable'; readonly missing: readonly MissingNetworkField[] };

export interface Completeness {
  readonly brandComplete: boolean;
  readonly missingBrand: readonly MissingField[];
  readonly networks: Readonly<Record<NetworkId, NetworkStatus>>;
  readonly readyNetworks: readonly NetworkId[];
  readonly complete: boolean;
}

export type FieldRef =
  | { readonly brand: MissingField }
  | { readonly network: NetworkId; readonly field: MissingNetworkField | 'active' };

export type GenerationBlock =
  | {
      readonly reason: 'brand_incomplete';
      readonly network: NetworkId;
      readonly completeness: Completeness;
    }
  | {
      readonly reason: 'network_unavailable';
      readonly network: NetworkId;
      readonly completeness: Completeness;
    };

export type GenerationCheck =
  { readonly allowed: true } | ({ readonly allowed: false } & GenerationBlock);

export type AgentContextResult =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly completeness: Completeness };
