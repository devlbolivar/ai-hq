import { buildProvisionalDraft } from '@ai-hq/domain';
import type { DraftRequest, ProvisionalDraft } from '@ai-hq/domain';

export interface DraftGenerator {
  generate(request: DraftRequest): Promise<ProvisionalDraft>;
}

export function createProvisionalDraftGenerator(): DraftGenerator {
  return {
    async generate(request) {
      return buildProvisionalDraft(request);
    },
  };
}
