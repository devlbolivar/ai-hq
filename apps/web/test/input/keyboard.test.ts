import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ZOOM_STEP } from '@ai-hq/domain';
import { attachKeyboard, createKeyboardInput, KEY_PAN_SPEED } from '../../src/input/keyboard';
import { createOfficeStore } from '../../src/state/store';

function setup({ modalOpen = false } = {}) {
  let open = modalOpen;
  const actions = {
    isModalOpen: vi.fn(() => open),
    panBy: vi.fn(),
    zoomAt: vi.fn(),
    recenter: vi.fn(),
    toggleDebug: vi.fn(),
    getViewport: vi.fn(() => ({ width: 1280, height: 800 })),
    selectNumber: vi.fn(),
    cycle: vi.fn(),
    deselect: vi.fn(),
    togglePause: vi.fn(),
    toggleBoard: vi.fn(),
    openNewTask: vi.fn(),
  };
  const setModalOpen = (value: boolean) => {
    open = value;
  };
  return { actions, input: createKeyboardInput(actions), setModalOpen };
}

function keyEvent(key: string, options: KeyboardEventInit = {}, type = 'keydown') {
  return new KeyboardEvent(type, { key, cancelable: true, bubbles: true, ...options });
}

describe('keyboard camera input', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
  });

  afterEach(() => container.remove());

  it.each([
    ['ArrowUp', 0, 60],
    ['w', 0, 60],
    ['W', 0, 60],
    ['ArrowDown', 0, -60],
    ['s', 0, -60],
    ['S', 0, -60],
    ['ArrowLeft', 60, 0],
    ['a', 60, 0],
    ['A', 60, 0],
    ['ArrowRight', -60, 0],
    ['d', -60, 0],
    ['D', -60, 0],
  ])('pans for held %s at 600 px/s with one delta per tick', (key, x, y) => {
    const { actions, input } = setup();
    expect(KEY_PAN_SPEED).toBe(600);
    const down = keyEvent(key);
    const repeat = keyEvent(key, { repeat: true });
    input.handleKeyDown(down);
    input.handleKeyDown(repeat);
    expect(down.defaultPrevented).toBe(true);
    expect(repeat.defaultPrevented).toBe(true);
    expect(actions.panBy).not.toHaveBeenCalled();

    input.tick(100);
    input.tick(50);
    expect(actions.panBy.mock.calls).toEqual([[{ x, y }], [{ x: x / 2, y: y / 2 }]]);

    input.handleKeyUp(keyEvent(key, {}, 'keyup'));
    input.tick(100);
    expect(actions.panBy).toHaveBeenCalledTimes(2);
  });

  it('combines axes, cancels opposing directions, and skips zero deltas', () => {
    const { actions, input } = setup();
    input.tick(100);
    expect(actions.panBy).not.toHaveBeenCalled();

    input.handleKeyDown(keyEvent('ArrowRight'));
    input.handleKeyDown(keyEvent('ArrowUp'));
    input.tick(0);
    expect(actions.panBy).not.toHaveBeenCalled();
    input.tick(100);
    expect(actions.panBy.mock.calls).toEqual([[{ x: -60, y: 60 }]]);

    input.handleKeyDown(keyEvent('a'));
    input.handleKeyDown(keyEvent('s'));
    input.tick(100);
    expect(actions.panBy).toHaveBeenCalledTimes(1);
  });

  it('keeps panning when one of two held keys for the same direction is released', () => {
    const { actions, input } = setup();
    input.handleKeyDown(keyEvent('ArrowRight'));
    input.handleKeyDown(keyEvent('D'));
    input.tick(100);
    input.handleKeyUp(keyEvent('d', {}, 'keyup'));
    input.tick(100);
    expect(actions.panBy.mock.calls).toEqual([[{ x: -60, y: 0 }], [{ x: -60, y: 0 }]]);
  });

  it.each([
    ['+', ZOOM_STEP],
    ['=', ZOOM_STEP],
    ['-', 1 / ZOOM_STEP],
  ])('zooms at the current viewport center on each %s keydown', (key, factor) => {
    const { actions, input } = setup();
    const down = keyEvent(key);
    const repeat = keyEvent(key, { repeat: true });
    input.handleKeyDown(down);
    actions.getViewport.mockReturnValue({ width: 800, height: 600 });
    input.handleKeyDown(repeat);
    expect(down.defaultPrevented).toBe(true);
    expect(repeat.defaultPrevented).toBe(true);
    expect(actions.zoomAt.mock.calls).toEqual([
      [{ x: 640, y: 400 }, factor],
      [{ x: 400, y: 300 }, factor],
    ]);
  });

  it('recenters on 0 and prevents its default', () => {
    const { actions, input } = setup();
    const event = keyEvent('0');
    input.handleKeyDown(event);
    expect(event.defaultPrevented).toBe(true);
    expect(actions.recenter).toHaveBeenCalledTimes(1);
  });

  it.each(['g', 'G'])('toggles debug mode on %s and prevents its default (FR-023)', (key) => {
    const { actions, input } = setup();
    const event = keyEvent(key);
    input.handleKeyDown(event);
    expect(event.defaultPrevented).toBe(true);
    expect(actions.toggleDebug).toHaveBeenCalledTimes(1);
    input.handleKeyUp(keyEvent(key, {}, 'keyup'));
    input.handleKeyDown(keyEvent(key));
    expect(actions.toggleDebug).toHaveBeenCalledTimes(2);
    input.tick(100);
    expect(actions.panBy).not.toHaveBeenCalled();
  });

  it('does not toggle debug again on auto-repeat while G is held', () => {
    const { actions, input } = setup();
    input.handleKeyDown(keyEvent('g'));
    const repeat = keyEvent('g', { repeat: true });
    input.handleKeyDown(repeat);
    expect(actions.toggleDebug).toHaveBeenCalledTimes(1);
    expect(repeat.defaultPrevented).toBe(true);
  });

  it.each(['q', 'Enter'])('leaves %s untouched', (key) => {
    const { actions, input } = setup();
    const event = keyEvent(key);
    input.handleKeyDown(event);
    input.tick(100);
    expect(event.defaultPrevented).toBe(false);
    expect(actions.panBy).not.toHaveBeenCalled();
    expect(actions.zoomAt).not.toHaveBeenCalled();
    expect(actions.recenter).not.toHaveBeenCalled();
    expect(actions.toggleDebug).not.toHaveBeenCalled();
  });

  it.each([
    ['<input>', 'input'],
    ['<textarea></textarea>', 'textarea'],
    ['<select></select>', 'select'],
    ['<div contenteditable></div>', 'div'],
    ['<div contenteditable><span></span></div>', 'span'],
  ])('ignores keydown from %s', (markup, selector) => {
    const { actions, input } = setup();
    container.innerHTML = markup;
    const target = container.querySelector(selector)!;
    container.addEventListener('keydown', input.handleKeyDown);
    for (const key of ['ArrowRight', '+', '0', 'g']) {
      expect(target.dispatchEvent(keyEvent(key))).toBe(true);
    }
    input.tick(100);
    expect(actions.panBy).not.toHaveBeenCalled();
    expect(actions.zoomAt).not.toHaveBeenCalled();
    expect(actions.recenter).not.toHaveBeenCalled();
    expect(actions.toggleDebug).not.toHaveBeenCalled();
  });

  it.each([{ ctrlKey: true }, { metaKey: true }, { altKey: true }])(
    'ignores modified keydown (%j)',
    (modifier) => {
      const { actions, input } = setup();
      for (const key of ['ArrowRight', '+', '=', '-', '0', 'g']) {
        const event = keyEvent(key, modifier);
        input.handleKeyDown(event);
        expect(event.defaultPrevented).toBe(false);
      }
      input.tick(100);
      expect(actions.panBy).not.toHaveBeenCalled();
      expect(actions.zoomAt).not.toHaveBeenCalled();
      expect(actions.recenter).not.toHaveBeenCalled();
      expect(actions.toggleDebug).not.toHaveBeenCalled();
    },
  );

  it('releases a held key even when keyup comes from an editable target with a modifier', () => {
    const { actions, input } = setup();
    const field = document.createElement('input');
    container.append(field);
    container.addEventListener('keyup', input.handleKeyUp);
    input.handleKeyDown(keyEvent('ArrowRight'));
    field.dispatchEvent(keyEvent('ArrowRight', { ctrlKey: true }, 'keyup'));
    input.tick(100);
    expect(actions.panBy).not.toHaveBeenCalled();
  });

  it('releases all held keys', () => {
    const { actions, input } = setup();
    input.handleKeyDown(keyEvent('ArrowUp'));
    input.handleKeyDown(keyEvent('ArrowRight'));
    input.releaseAll();
    input.tick(100);
    expect(actions.panBy).not.toHaveBeenCalled();
  });

  it.each(['input', 'textarea', 'select', '[contenteditable] span'])(
    'releases held directions when focus enters %s until detached',
    (selector) => {
      const { actions, input } = setup();
      container.innerHTML =
        '<input><textarea></textarea><select></select><div contenteditable><span></span></div>';
      const field = container.querySelector(selector)!;
      const detach = attachKeyboard(window, input);
      try {
        container.dispatchEvent(keyEvent('w'));
        container.dispatchEvent(keyEvent('d'));
        field.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
        input.tick(100);
        expect(actions.panBy).not.toHaveBeenCalled();
      } finally {
        detach();
      }
      input.handleKeyDown(keyEvent('w'));
      field.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      input.tick(100);
      expect(actions.panBy).toHaveBeenCalledWith({ x: 0, y: 60 });
    },
  );

  it('wires keydown, keyup and blur on the window and detaches all three', () => {
    const { actions, input } = setup();
    const keyDown = vi.spyOn(input, 'handleKeyDown');
    const keyUp = vi.spyOn(input, 'handleKeyUp');
    const releaseAll = vi.spyOn(input, 'releaseAll');
    const detach = attachKeyboard(window, input);
    try {
      container.dispatchEvent(keyEvent('ArrowRight'));
      input.tick(100);
      container.dispatchEvent(keyEvent('ArrowRight', {}, 'keyup'));
      input.tick(100);
      expect(actions.panBy.mock.calls).toEqual([[{ x: -60, y: 0 }]]);

      container.dispatchEvent(keyEvent('ArrowRight'));
      window.dispatchEvent(new Event('blur'));
      input.tick(100);
      expect(actions.panBy).toHaveBeenCalledTimes(1);
      expect(keyDown).toHaveBeenCalledTimes(2);
      expect(keyUp).toHaveBeenCalledTimes(1);
      expect(releaseAll).toHaveBeenCalledTimes(1);
    } finally {
      detach();
    }

    container.dispatchEvent(keyEvent('ArrowRight'));
    container.dispatchEvent(keyEvent('ArrowRight', {}, 'keyup'));
    window.dispatchEvent(new Event('blur'));
    expect(keyDown).toHaveBeenCalledTimes(2);
    expect(keyUp).toHaveBeenCalledTimes(1);
    expect(releaseAll).toHaveBeenCalledTimes(1);
  });

  describe('agent selection keys (FR-029, US2-2…US2-5, US2-9)', () => {
    it.each([1, 2, 3, 4, 5, 6, 7, 8, 9])('%i selects agent number %i', (n) => {
      const { actions, input } = setup();
      const event = keyEvent(String(n));
      input.handleKeyDown(event);
      expect(actions.selectNumber).toHaveBeenCalledWith(n);
      expect(event.defaultPrevented).toBe(true);
    });

    it('Tab cycles forward and Shift+Tab backward, preventing focus moves', () => {
      const { actions, input } = setup();
      const tab = keyEvent('Tab');
      const back = keyEvent('Tab', { shiftKey: true });
      input.handleKeyDown(tab);
      input.handleKeyDown(back);
      expect(actions.cycle.mock.calls).toEqual([[1], [-1]]);
      expect(tab.defaultPrevented).toBe(true);
      expect(back.defaultPrevented).toBe(true);
    });

    it('Escape deselects', () => {
      const { actions, input } = setup();
      const event = keyEvent('Escape');
      input.handleKeyDown(event);
      expect(actions.deselect).toHaveBeenCalledTimes(1);
      expect(event.defaultPrevented).toBe(true);
    });

    it('0 still recenters and is not an agent number', () => {
      const { actions, input } = setup();
      input.handleKeyDown(keyEvent('0'));
      expect(actions.recenter).toHaveBeenCalledTimes(1);
      expect(actions.selectNumber).not.toHaveBeenCalled();
    });

    it.each([
      ['<input>', 'input'],
      ['<textarea></textarea>', 'textarea'],
      ['<select></select>', 'select'],
      ['<button>Editar</button>', 'button'],
      ['<a href="#x">enlace</a>', 'a'],
      ['<div contenteditable><span></span></div>', 'span'],
    ])('keeps native behaviour with focus on %s', (markup, selector) => {
      const { actions, input } = setup();
      container.innerHTML = markup;
      const target = container.querySelector(selector)!;
      container.addEventListener('keydown', input.handleKeyDown);
      for (const [key, options] of [
        ['3', {}],
        ['Tab', {}],
        ['Tab', { shiftKey: true }],
        ['Escape', {}],
      ] as const) {
        expect(target.dispatchEvent(keyEvent(key, options))).toBe(true);
      }
      expect(actions.selectNumber).not.toHaveBeenCalled();
      expect(actions.cycle).not.toHaveBeenCalled();
      expect(actions.deselect).not.toHaveBeenCalled();
    });

    it('001 shortcuts keep working with focus on a button or link (their rule is unchanged)', () => {
      const { actions, input } = setup();
      container.innerHTML = '<button>Recentrar</button><a href="#x">x</a>';
      container.addEventListener('keydown', input.handleKeyDown);
      container.querySelector('button')!.dispatchEvent(keyEvent('g'));
      container.querySelector('a')!.dispatchEvent(keyEvent('0'));
      expect(actions.toggleDebug).toHaveBeenCalledTimes(1);
      expect(actions.recenter).toHaveBeenCalledTimes(1);
    });

    it.each([{ ctrlKey: true }, { metaKey: true }, { altKey: true }])(
      'ignores modified selection keys (%j)',
      (modifier) => {
        const { actions, input } = setup();
        for (const key of ['3', 'Tab', 'Escape']) {
          const event = keyEvent(key, modifier);
          input.handleKeyDown(event);
          expect(event.defaultPrevented).toBe(false);
        }
        expect(actions.selectNumber).not.toHaveBeenCalled();
        expect(actions.cycle).not.toHaveBeenCalled();
        expect(actions.deselect).not.toHaveBeenCalled();
      },
    );
  });

  describe('Space pauses the simulation (FR-020, US3-8)', () => {
    it('toggles pause once per press and prevents page scrolling', () => {
      const { actions, input } = setup();
      const event = keyEvent(' ');
      input.handleKeyDown(event);
      input.handleKeyDown(keyEvent(' ', { repeat: true }));
      expect(actions.togglePause).toHaveBeenCalledTimes(1);
      expect(event.defaultPrevented).toBe(true);
    });

    it.each([
      ['<input>', 'input'],
      ['<textarea></textarea>', 'textarea'],
      ['<select></select>', 'select'],
      ['<button>Editar</button>', 'button'],
      ['<a href="#x">enlace</a>', 'a'],
      ['<div contenteditable></div>', 'div'],
    ])('keeps native behaviour with focus on %s', (markup, selector) => {
      const { actions, input } = setup();
      container.innerHTML = markup;
      const target = container.querySelector(selector)!;
      container.addEventListener('keydown', input.handleKeyDown);
      expect(target.dispatchEvent(keyEvent(' '))).toBe(true);
      expect(actions.togglePause).not.toHaveBeenCalled();
    });

    it('ignores Space with a modifier', () => {
      const { actions, input } = setup();
      input.handleKeyDown(keyEvent(' ', { ctrlKey: true }));
      expect(actions.togglePause).not.toHaveBeenCalled();
    });
  });

  describe('modal editor guard (FR-029, US2-9, US4-6)', () => {
    it('no office shortcut acts while the editor is open, 001 ones included', () => {
      const { actions, input } = setup({ modalOpen: true });
      for (const [key, options] of [
        ['ArrowRight', {}],
        ['+', {}],
        ['0', {}],
        ['g', {}],
        ['3', {}],
        ['Tab', {}],
        ['Tab', { shiftKey: true }],
        ['Escape', {}],
        [' ', {}],
      ] as const) {
        const event = keyEvent(key, options);
        input.handleKeyDown(event);
        expect(event.defaultPrevented, key).toBe(false);
      }
      input.tick(100);
      for (const action of Object.values(actions)) {
        if (action !== actions.isModalOpen && action !== actions.getViewport) {
          expect(action).not.toHaveBeenCalled();
        }
      }
    });

    it('no shortcut acts while the brand kit form or the context dialog is open (003)', () => {
      for (const open of ['brand-kit', 'context'] as const) {
        const store = createOfficeStore({ viewport: { width: 1280, height: 800 }, paused: true });
        if (open === 'brand-kit') store.getState().openBrandKit();
        else store.getState().openContext('copywriter');
        const { actions } = setup();
        const input = createKeyboardInput({
          ...actions,
          isModalOpen: () => store.getState().isModalOpen(),
        });
        for (const [key, options] of [
          [' ', {}],
          ['Escape', {}],
          ['Tab', {}],
          ['Tab', { shiftKey: true }],
          ...['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((k) => [k, {}] as const),
          ['ArrowUp', {}],
          ['ArrowLeft', {}],
          ['w', {}],
          ['a', {}],
          ['s', {}],
          ['d', {}],
          ['+', {}],
          ['-', {}],
          ['0', {}],
          ['g', {}],
          ['G', {}],
        ] as const) {
          const event = keyEvent(key, options);
          input.handleKeyDown(event);
          expect(event.defaultPrevented, `${open} ${key}`).toBe(false);
        }
        input.tick(100);
        for (const action of Object.values(actions)) {
          if (action !== actions.isModalOpen && action !== actions.getViewport) {
            expect(action, open).not.toHaveBeenCalled();
          }
        }
      }
    });

    it('a held pan key stops panning when the editor opens', () => {
      const { actions, input, setModalOpen } = setup();
      input.handleKeyDown(keyEvent('ArrowRight'));
      input.tick(100);
      expect(actions.panBy).toHaveBeenCalledTimes(1);
      setModalOpen(true);
      input.tick(100);
      setModalOpen(false);
      input.tick(100);
      expect(actions.panBy).toHaveBeenCalledTimes(1);
    });
  });

  describe('content board shortcuts (004, FR-028)', () => {
    it.each(['b', 'B'])('%s toggles the board', (key) => {
      const { actions, input } = setup();
      const event = keyEvent(key);
      input.handleKeyDown(event);
      expect(actions.toggleBoard).toHaveBeenCalledTimes(1);
      expect(event.defaultPrevented).toBe(true);
    });

    it.each(['n', 'N'])('%s opens "Nueva tarea"', (key) => {
      const { actions, input } = setup();
      input.handleKeyDown(keyEvent(key));
      expect(actions.openNewTask).toHaveBeenCalledTimes(1);
      expect(actions.toggleBoard).not.toHaveBeenCalled();
    });

    it('holding B or N does not repeat the action', () => {
      const { actions, input } = setup();
      input.handleKeyDown(keyEvent('b', { repeat: true }));
      input.handleKeyDown(keyEvent('n', { repeat: true }));
      expect(actions.toggleBoard).not.toHaveBeenCalled();
      expect(actions.openNewTask).not.toHaveBeenCalled();
    });

    it('neither acts with a modal open', () => {
      const { actions, input } = setup({ modalOpen: true });
      input.handleKeyDown(keyEvent('b'));
      input.handleKeyDown(keyEvent('n'));
      expect(actions.toggleBoard).not.toHaveBeenCalled();
      expect(actions.openNewTask).not.toHaveBeenCalled();
    });

    it.each(['input', 'textarea', 'select', 'div[contenteditable]'])(
      'neither acts while typing in %s',
      (selector) => {
        const { actions, input } = setup();
        const [tag = 'div', attr] = selector.split('[');
        const field = document.createElement(tag);
        if (attr) field.setAttribute('contenteditable', 'true');
        document.body.append(field);
        for (const key of ['b', 'n']) {
          const event = new KeyboardEvent('keydown', { key, cancelable: true, bubbles: true });
          field.dispatchEvent(event);
          input.handleKeyDown(event);
          expect(event.defaultPrevented).toBe(false);
        }
        field.remove();
        expect(actions.toggleBoard).not.toHaveBeenCalled();
        expect(actions.openNewTask).not.toHaveBeenCalled();
      },
    );

    it('acts with the focus on a button (only editable fields block it)', () => {
      const { actions, input } = setup();
      const button = document.createElement('button');
      document.body.append(button);
      const event = new KeyboardEvent('keydown', { key: 'b', cancelable: true, bubbles: true });
      button.dispatchEvent(event);
      input.handleKeyDown(event);
      button.remove();
      expect(actions.toggleBoard).toHaveBeenCalledTimes(1);
    });

    it('with Ctrl, Meta or Alt the keys do nothing', () => {
      const { actions, input } = setup();
      input.handleKeyDown(keyEvent('b', { ctrlKey: true }));
      input.handleKeyDown(keyEvent('n', { metaKey: true }));
      input.handleKeyDown(keyEvent('b', { altKey: true }));
      expect(actions.toggleBoard).not.toHaveBeenCalled();
      expect(actions.openNewTask).not.toHaveBeenCalled();
    });
  });
});
