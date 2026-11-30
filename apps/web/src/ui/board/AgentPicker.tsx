import { useId } from 'react';
import type { AgentProfile, BusyAgents } from '@ai-hq/domain';

export interface AgentPickerProps {
  readonly agents: readonly AgentProfile[];
  /** Agent id → title of the task it drafts (FR-012). */
  readonly busy: BusyAgents;
  /** Not offered at all (the current assignee in a handoff, US6-3). */
  readonly exclude?: string | null;
  readonly value: string | null;
  onChange(agentId: string): void;
}

/** `radiogroup` "Agente": busy agents disabled with "Ocupado con «tarea»". */
export function AgentPicker({ agents, busy, exclude = null, value, onChange }: AgentPickerProps) {
  const id = useId();
  return (
    <div role="radiogroup" aria-label="Agente" className="mt-3 space-y-1 text-sm">
      {agents
        .filter((a) => a.id !== exclude)
        .map((agent) => {
          const busyWith = busy[agent.id];
          const reasonId = `${id}-${agent.id}`;
          return (
            <label
              key={agent.id}
              className={`flex items-center gap-2 rounded px-2 py-1 ${busyWith ? 'opacity-60' : 'hover:bg-slate-800'}`}
            >
              <input
                type="radio"
                name={id}
                checked={value === agent.id}
                disabled={busyWith !== undefined}
                aria-describedby={busyWith ? reasonId : undefined}
                onChange={() => onChange(agent.id)}
              />
              <span>
                {agent.name} <span className="text-xs text-slate-400">· {agent.role}</span>
              </span>
              {busyWith ? (
                <span id={reasonId} className="ml-auto text-xs text-amber-300">
                  Ocupado con «{busyWith}»
                </span>
              ) : null}
            </label>
          );
        })}
    </div>
  );
}
