import type { CSSProperties, ReactNode } from 'react';
import { NETWORKS, type NetworkId } from '@ai-hq/domain';
import { NETWORK_COLORS } from '../../render/palette';

export interface PhonePreviewProps {
  readonly platform: NetworkId;
  /** Handle of the network in the brand kit, when there is one. */
  readonly handle: string | null;
  readonly children: ReactNode;
}

/**
 * Phone-shaped frame drawn with plain CSS: a header in the network's own color with its name and
 * handle, never an official logo (FR-023, constitución VIII).
 */
export function PhonePreview({ platform, handle, children }: PhonePreviewProps) {
  const name = NETWORKS.find((n) => n.id === platform)?.name ?? platform;
  const color = { '--network-color': NETWORK_COLORS[platform] } as CSSProperties;
  return (
    <figure
      aria-label={`Vista previa en ${name}`}
      className="mx-auto flex w-72 flex-col overflow-hidden rounded-[2rem] border-4 border-slate-600 bg-slate-950 shadow-xl"
    >
      <div aria-hidden="true" className="mx-auto mt-1.5 h-1.5 w-16 rounded-full bg-slate-700" />
      <figcaption
        data-testid="phone-header"
        style={color}
        className="mt-1.5 flex items-center gap-2 bg-(--network-color) px-3 py-1.5 text-sm font-semibold text-white"
      >
        <span>{name}</span>
        {handle && <span className="font-normal opacity-90">{handle}</span>}
      </figcaption>
      <div className="max-h-96 min-h-48 overflow-y-auto p-3 text-sm text-slate-100">{children}</div>
    </figure>
  );
}
