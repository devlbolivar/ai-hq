import { EMPTY_BRAND_KIT, canGenerate, generationMissing } from '@ai-hq/domain';
import type { NetworkId } from '@ai-hq/domain';
import { Hono } from 'hono';
// TODO(Claude): import from @ai-hq/shared
import { generationCheckRequestSchema } from '../../../../packages/shared/src/api';
// TODO(Claude): import from @ai-hq/shared
import type { GenerationGateResult } from '../../../../packages/shared/src/api';
// TODO(Claude): import from @ai-hq/shared
import { shapeIssues } from '../../../../packages/shared/src/brandKit';
import type { BrandKitRepository } from '../brandKit/repository';

export type { GenerationGateResult };

type Reader = Pick<BrandKitRepository, 'read'>;

export function generationGate(repository: Reader) {
  return {
    async check(network: NetworkId): Promise<GenerationGateResult> {
      const state = await repository.read();
      if (state.state === 'missing') {
        return {
          allowed: false,
          reason: 'brand_kit_missing',
          missing: [...generationMissing(canGenerate(EMPTY_BRAND_KIT, network))],
        };
      }
      if (state.state === 'invalid') {
        return {
          allowed: false,
          reason: 'brand_kit_invalid',
          missing: state.issues.map(({ message }) => message),
        };
      }

      const result = canGenerate(state.brandKit, network);
      return result.allowed
        ? { allowed: true }
        : { allowed: false, reason: result.reason, missing: [...generationMissing(result)] };
    },
  };
}

export function generationRoutes(repository: Reader) {
  const gate = generationGate(repository);
  return new Hono().post('/generation/check', async (c) => {
    let input: unknown;
    try {
      input = JSON.parse(await c.req.text());
    } catch {
      return c.json({ error: 'invalid_json' }, 400);
    }

    const request = generationCheckRequestSchema.safeParse(input);
    if (!request.success) {
      return c.json({ error: 'invalid_request', issues: shapeIssues(request.error) }, 400);
    }

    try {
      const result = await gate.check(request.data.network);
      return result.allowed ? c.json(result, 200) : c.json(result, 409);
    } catch {
      return c.json({ error: 'read_failed' }, 500);
    }
  });
}
