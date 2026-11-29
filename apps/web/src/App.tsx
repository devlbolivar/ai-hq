import type { QueryClient } from '@tanstack/react-query';
import { AppProviders } from './AppProviders';
import { OfficeCanvas } from './render/OfficeCanvas';
import { BrandKitButton } from './ui/brandKit/BrandKitButton';
import { BrandKitDialog } from './ui/brandKit/BrandKitDialog';
import { GenerationNotice } from './ui/brandKit/GenerationNotice';
import { AgentContextDialog } from './ui/AgentContextDialog';
import { AgentEditor } from './ui/AgentEditor';
import { AgentPanel } from './ui/AgentPanel';
import { DebugToggle } from './ui/DebugToggle';
import { HoverLabel } from './ui/HoverLabel';
import { Notice } from './ui/Notice';
import { PathStatus } from './ui/PathStatus';
import { PauseIndicator } from './ui/PauseIndicator';
import { RecenterButton } from './ui/RecenterButton';
import { TeamPanel } from './ui/TeamPanel';

export function App({ queryClient }: { readonly queryClient?: QueryClient } = {}) {
  return (
    <AppProviders queryClient={queryClient}>
      <main className="relative h-full overflow-hidden">
        <h1 className="sr-only">AI HQ — Marketing</h1>
        <OfficeCanvas />
        <TeamPanel />
        <AgentPanel />
        <AgentEditor />
        <HoverLabel />
        <PathStatus />
        <PauseIndicator />
        <Notice />
        <DebugToggle />
        {/* 003 column above "Recentrar" (ui-contract "Ubicación"): only its controls take pointer events. */}
        <div
          data-testid="brand-kit-column"
          className="pointer-events-none absolute right-4 bottom-16 flex w-72 max-w-[18rem] flex-col items-end gap-2"
        >
          <BrandKitButton />
          <GenerationNotice />
        </div>
        <RecenterButton />
        <BrandKitDialog />
        <AgentContextDialog />
      </main>
    </AppProviders>
  );
}
