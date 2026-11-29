import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { createOfficeStore } from '../../../src/state/store';
import { DropTargetLabel } from '../../../src/ui/board/DropTargetLabel';

afterEach(cleanup);

describe('DropTargetLabel (US2-2)', () => {
  it('names the agent under a dragged card and disappears off it', () => {
    const store = createOfficeStore({ viewport: { width: 1280, height: 800 }, paused: true });
    render(<DropTargetLabel store={store} />);
    expect(screen.queryByRole('status')).toBeNull();
    act(() => {
      store.getState().startTaskDrag('t');
      store.getState().setDropTarget('scriptwriter');
    });
    expect(screen.getByRole('status').textContent).toBe('Asignar a Scriptwriter');
    act(() => store.getState().setDropTarget(null));
    expect(screen.queryByRole('status')).toBeNull();
  });
});
