import { createTask, NETWORK_FORMATS, NETWORKS, type ContentTask } from '@ai-hq/domain';

/** Deterministic UUID v4 for fixture task `n` (stored tasks carry UUIDs). */
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/**
 * `count` tasks spread over the networks, half of them with brief and pillar ("Brief"), as an
 * "AI HQ export" v2 file with only the task section (the brand kit is left as it is).
 */
export function tasksExport(count: number, pillar: string): string {
  const tasks: { task: ContentTask }[] = [];
  for (let i = 0; i < count; i++) {
    const network = NETWORKS[i % NETWORKS.length]!.id;
    const format = NETWORK_FORMATS[network][0]!;
    const withBrief = i % 2 === 0;
    const task = createTask(
      {
        title: `Tarea de carga ${i + 1}`,
        brief: withBrief ? 'Brief de la prueba de rendimiento' : '',
        platform: network,
        format,
        pillar: withBrief ? pillar : '',
        priority: (['high', 'med', 'low'] as const)[i % 3]!,
        dueDate: i % 4 === 0 ? '2026-12-31' : null,
        tags: [],
      },
      { id: uuid(i + 1), now: new Date(Date.UTC(2026, 10, 28, 10, 0, i)).toISOString() },
    );
    tasks.push({ task });
  }
  return JSON.stringify({
    format: 'ai-hq-export',
    version: 2,
    exportedAt: new Date().toISOString(),
    sections: { contentTasks: tasks },
  });
}
