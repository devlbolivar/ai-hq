import { createTask, EMPTY_BRAND_KIT } from '@ai-hq/domain';
import type { BrandKit, NormalizedTaskInput } from '@ai-hq/domain';

export const clock = () => new Date(2026, 10, 28, 23, 59);
export const now = clock().toISOString();
export const taskId = (index: number) =>
  '00000000-0000-4000-8000-' + String(index).padStart(12, '0');
export const nextId = () => {
  let index = 0;
  return () => taskId(++index);
};

export const input: NormalizedTaskInput = {
  title: 'Ejemplo',
  brief: 'Un brief',
  pillar: 'Guías',
  platform: 'x',
  format: 'post',
  priority: 'med',
  tags: [],
  dueDate: null,
};

export const taskFixture = (index = 1, at = now) =>
  createTask(input, { id: taskId(index), now: at });

export const readyKit: BrandKit = {
  ...EMPTY_BRAND_KIT,
  niche: 'Café',
  audience: 'Lectores',
  voice: { description: 'Clara', doExamples: ['Hola'], dontExamples: ['Adiós'] },
  pillars: ['Guías'],
  ctas: ['Lee más'],
  languages: ['es'],
  networks: {
    ...EMPTY_BRAND_KIT.networks,
    x: { active: true, handle: '@cafe', objective: 'community', frequency: 1, formats: ['post'] },
  },
};

export function signal() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
