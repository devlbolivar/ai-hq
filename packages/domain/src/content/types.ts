import type { ContentFormat, IssuePath, NetworkId } from '../brand/types';

export type TaskStatus =
  'idea' | 'brief' | 'drafting' | 'review' | 'approved' | 'scheduled' | 'published' | 'rejected';
export type Priority = 'low' | 'med' | 'high';

export interface ContentTask {
  readonly id: string;
  readonly title: string;
  readonly brief: string;
  readonly platform: NetworkId;
  readonly format: ContentFormat;
  readonly pillar: string;
  readonly priority: Priority;
  readonly status: TaskStatus;
  readonly assigneeId: string | null;
  readonly blocked: Blocked | null;
  readonly outputs: readonly DraftVersion[];
  readonly approvedVersion: number | null;
  readonly feedback: readonly Feedback[];
  readonly handoffs: readonly Handoff[];
  readonly dueDate: string | null;
  readonly tags: readonly string[];
  readonly schedule: { readonly date: string; readonly time: string | null } | null;
  readonly published: { readonly at: string; readonly url: string | null } | null;
  readonly history: readonly Transition[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface Blocked {
  readonly reason:
    | 'brand_incomplete'
    | 'network_unavailable'
    | 'brand_kit_missing'
    | 'brand_kit_invalid'
    | 'imported';
  readonly missing: readonly string[];
  readonly at: string;
}

export interface Feedback {
  readonly id: string;
  readonly kind: 'changes_requested' | 'rejected';
  readonly text: string;
  readonly version: number;
  readonly at: string;
}

export interface Handoff {
  readonly id: string;
  readonly fromAgentId: string;
  readonly toAgentId: string;
  readonly note: string;
  readonly fromVersion: number;
  readonly at: string;
}

export interface Transition {
  readonly from: TaskStatus | null;
  readonly to: TaskStatus;
  readonly at: string;
}

export interface DraftVersion {
  readonly version: number;
  readonly agentId: string;
  readonly source: 'simulated';
  readonly basedOn: number | null;
  readonly content: DraftOutput;
  readonly notes: readonly string[];
  readonly violations: readonly Violation[];
  readonly createdAt: string;
}

export type AspectRatio = '9:16' | '4:5' | '1:1' | '16:9';

export type DraftOutput =
  | {
      readonly kind: 'text';
      readonly text: string;
      readonly hashtags: readonly string[];
      readonly aspectRatio: AspectRatio | null;
    }
  | {
      readonly kind: 'thread';
      readonly posts: readonly string[];
      readonly hashtags: readonly string[];
    }
  | {
      readonly kind: 'video';
      readonly title: string;
      readonly hook: string;
      readonly beats: readonly string[];
      readonly cta: string;
      readonly durationSec: number;
      readonly aspectRatio: AspectRatio;
      readonly caption: string;
      readonly hashtags: readonly string[];
    }
  | {
      readonly kind: 'carousel';
      readonly slides: readonly { readonly title: string; readonly body: string }[];
      readonly aspectRatio: AspectRatio;
      readonly caption: string;
      readonly hashtags: readonly string[];
    };

export interface PlatformRule {
  readonly textMax?: readonly {
    readonly field: 'text' | 'caption' | 'post' | 'title' | 'description';
    readonly max: number;
  }[];
  readonly hashtagsMax?: number;
  readonly durationMaxSec?: number;
  readonly slides?: { readonly min: number; readonly max: number };
  readonly posts?: { readonly min: number; readonly max: number };
  readonly aspectRatios?: readonly AspectRatio[];
}

export interface Violation {
  readonly rule: 'text_length' | 'hashtags' | 'duration' | 'slides' | 'posts' | 'aspect_ratio';
  readonly field: string;
  readonly actual: number | string;
  readonly limit: number | string;
  readonly message: string;
}

export type TaskCommand =
  | {
      readonly type: 'assign';
      readonly agentId: string;
      readonly gate: GateResult;
      readonly busy: BusyAgents;
    }
  | { readonly type: 'produce'; readonly gate: GateResult; readonly draft: ProvisionalDraft | null }
  | { readonly type: 'retry'; readonly gate: GateResult }
  | { readonly type: 'approve'; readonly confirmViolations: boolean }
  | {
      readonly type: 'request_changes';
      readonly feedback: string;
      readonly gate: GateResult;
      readonly busy: BusyAgents;
    }
  | {
      readonly type: 'handoff';
      readonly toAgentId: string;
      readonly note: string;
      readonly gate: GateResult;
      readonly busy: BusyAgents;
    }
  | { readonly type: 'reject'; readonly reason: string }
  | {
      readonly type: 'schedule';
      readonly date: string;
      readonly time: string | null;
      readonly today: string;
    }
  | { readonly type: 'unschedule' }
  | { readonly type: 'publish'; readonly url: string | null };

export type BusyAgents = Readonly<Record<string, string>>;
export type GateResult =
  | { readonly allowed: true }
  | {
      readonly allowed: false;
      readonly reason: Blocked['reason'];
      readonly missing: readonly string[];
    };

export type RejectionCode =
  | 'invalid_transition'
  | 'brief_incomplete'
  | 'agent_busy'
  | 'unknown_agent'
  | 'same_agent'
  | 'generation_blocked'
  | 'not_blocked'
  | 'blocked'
  | 'violations_unconfirmed'
  | 'feedback_required'
  | 'version_limit'
  | 'invalid_draft'
  | 'date_in_past'
  | 'invalid_date'
  | 'invalid_url'
  | 'text_too_long'
  | 'not_editable'
  | 'not_approved'
  | 'task_too_large';

export interface Rejection {
  readonly code: RejectionCode;
  readonly message: string;
  readonly missing?: readonly string[];
}

export interface TaskInput {
  readonly title: string;
  readonly brief: string;
  readonly platform: string;
  readonly format: string;
  readonly pillar: string;
  readonly priority: string;
  readonly dueDate: string | null;
  readonly tags: readonly string[];
}

export interface NormalizedTaskInput extends TaskInput {
  readonly platform: NetworkId;
  readonly format: ContentFormat;
  readonly priority: Priority;
}

export interface DraftRequest {
  readonly task: Pick<ContentTask, 'title' | 'brief' | 'pillar' | 'platform' | 'format'>;
  readonly agent: { readonly id: string; readonly name: string; readonly role: string };
  readonly previous: DraftOutput | null;
  readonly feedback: readonly string[];
  readonly handoff: {
    readonly fromVersion: number;
    readonly fromAgentName: string;
    readonly note: string;
  } | null;
}

export interface ProvisionalDraft {
  readonly content: DraftOutput;
  readonly notes: readonly string[];
}

export interface TaskIssue {
  readonly path: IssuePath;
  readonly code: string;
  readonly message: string;
}

export interface DraftIssue {
  readonly path: IssuePath;
  readonly code: string;
  readonly message: string;
}
