import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ZERO_INVENTION_RULE } from '@ai-hq/domain';

describe('shared test project', () => {
  it('runs with zod and the domain package available', () => {
    expect(z.string().parse('ok')).toBe('ok');
    expect(ZERO_INVENTION_RULE.length).toBeGreaterThan(0);
  });
});
