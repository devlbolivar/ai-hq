import type { QueryClient } from '@tanstack/react-query';
import { AppProviders } from './AppProviders';
import { OfficeCanvas } from './render/OfficeCanvas';
import { officeStore } from './state/store';
import { TaskDirector } from './state/useTaskDirector';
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
import { Board } from './ui/board/Board';
import { BoardToggle } from './ui/board/BoardToggle';
import { DropTargetLabel } from './ui/board/DropTargetLabel';
import { TaskDetail } from './ui/board/TaskDetail';
import { TaskForm } from './ui/board/TaskForm';

export function App({ queryClient }: { readonly queryClient?: QueryClient } = {}) {
  return (
    <AppProviders queryClient={queryClient}>
      <main className="relative h-full overflow-hidden">
        <h1 className="sr-only">AI HQ — Marketing</h1>
        <OfficeCanvas />
        <TaskDirector store={officeStore} />
        {/* Before the overlays so notices and status chips stay on top of the board (FR-028). */}
        <Board />
        <TeamPanel />
        <AgentPanel />
        <AgentEditor />
        <HoverLabel />
        <DropTargetLabel />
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
        <BoardToggle />
        <RecenterButton />
        <BrandKitDialog />
        <AgentContextDialog />
        <TaskForm />
        <TaskDetail />
      </main>
    </AppProviders>
  );
}
