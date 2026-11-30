import { afterEach, describe, expect, it, vi } from 'vitest';
import { agentPosition, CHARACTER_BODY, positionToWorld, worldToScreen } from '@ai-hq/domain';
import { attachTaskDrop, type TaskDropActions } from '../../src/input/taskDrop';
import { DROP_RING_COLOR, ringColor } from '../../src/render/drawRing';
import { createOfficeStore } from '../../src/state/store';

const viewport = { width: 1280, height: 800 };

function bodyCenter(store: ReturnType<typeof createOfficeStore>, id: string) {
  const { camera, layout, sim } = store.getState();
  const agent = sim.agents.find((a) => a.id === id)!;
  const feet = positionToWorld(agentPosition(agent), layout.tile);
  return worldToScreen(camera, { x: feet.x, y: feet.y - CHARACTER_BODY.height / 2 });
}

describe('store.agentAtScreen (FR-011)', () => {
  it('finds the character under a canvas point and nothing on empty floor', () => {
    const store = createOfficeStore({ viewport, paused: true });
    expect(store.getState().agentAtScreen(bodyCenter(store, 'scriptwriter'))).toBe('scriptwriter');
    expect(store.getState().agentAtScreen({ x: 2, y: 2 })).toBeNull();
  });
});

describe('ringColor (drop target highlight)', () => {
  it('rings the selected agent in its color and the drop target in the drop color', () => {
    expect(ringColor('a', { selected: 'a', dropTarget: null }, 0x123456)).toBe(0x123456);
    expect(ringColor('a', { selected: null, dropTarget: 'a' }, 0x123456)).toBe(DROP_RING_COLOR);
    expect(ringColor('a', { selected: 'a', dropTarget: 'a' }, 0x123456)).toBe(DROP_RING_COLOR);
    expect(ringColor('a', { selected: 'b', dropTarget: 'c' }, 0x123456)).toBeNull();
  });
});

describe('attachTaskDrop (US2-1, US2-2, FR-011)', () => {
  let detach = () => {};
  afterEach(() => detach());

  function setup(dragging: string | null = 't1') {
    const host = document.createElement('div');
    host.getBoundingClientRect = () => ({ left: 10, top: 20 }) as DOMRect;
    document.body.append(host);
    const actions = {
      draggedTaskId: vi.fn(() => dragging),
      agentAt: vi.fn((point: { x: number; y: number }) => (point.x === 90 ? 'copywriter' : null)),
      setDropTarget: vi.fn(),
      endDrag: vi.fn(),
      dropTask: vi.fn(),
    } satisfies TaskDropActions;
    detach = attachTaskDrop(host, actions);
    return { host, actions };
  }

  const event = (type: string, clientX: number, clientY: number) => {
    const e = new Event(type, { bubbles: true, cancelable: true }) as DragEvent;
    Object.assign(e, { clientX, clientY, dataTransfer: { dropEffect: 'none' } });
    return e;
  };

  it('over a character: accepts the drop and marks that agent as the target', () => {
    const { host, actions } = setup();
    const over = event('dragover', 100, 50);
    host.dispatchEvent(over);
    expect(over.defaultPrevented).toBe(true);
    expect(actions.agentAt).toHaveBeenCalledWith({ x: 90, y: 30 });
    expect(actions.setDropTarget).toHaveBeenLastCalledWith('copywriter');
  });

  it('off a character: no target and the drop is not accepted', () => {
    const { host, actions } = setup();
    const over = event('dragover', 300, 50);
    host.dispatchEvent(over);
    expect(over.defaultPrevented).toBe(false);
    expect(actions.setDropTarget).toHaveBeenLastCalledWith(null);
  });

  it('dropping on a character assigns the dragged task to it and ends the drag', () => {
    const { host, actions } = setup();
    const drop = event('drop', 100, 50);
    host.dispatchEvent(drop);
    expect(drop.defaultPrevented).toBe(true);
    expect(actions.dropTask).toHaveBeenCalledWith('t1', 'copywriter');
    expect(actions.endDrag).toHaveBeenCalled();
  });

  it('dropping elsewhere changes nothing', () => {
    const { host, actions } = setup();
    host.dispatchEvent(event('drop', 300, 50));
    expect(actions.dropTask).not.toHaveBeenCalled();
  });

  it('leaving the canvas clears the target', () => {
    const { host, actions } = setup();
    host.dispatchEvent(event('dragleave', 0, 0));
    expect(actions.setDropTarget).toHaveBeenLastCalledWith(null);
  });

  it('ignores drags that are not task cards', () => {
    const { host, actions } = setup(null);
    const over = event('dragover', 100, 50);
    host.dispatchEvent(over);
    host.dispatchEvent(event('drop', 100, 50));
    expect(over.defaultPrevented).toBe(false);
    expect(actions.setDropTarget).not.toHaveBeenCalled();
    expect(actions.dropTask).not.toHaveBeenCalled();
  });
});
