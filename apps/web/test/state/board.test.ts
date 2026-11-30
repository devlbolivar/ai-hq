import { describe, expect, it } from 'vitest';
import { createOfficeStore } from '../../src/state/store';

const viewport = { width: 1280, height: 800 };

describe('content board state (ui-contract "Botón y tablero", "Teclado")', () => {
  it('starts closed, in the status view, with no dialog, drag or phases', () => {
    const state = createOfficeStore({ viewport }).getState();
    expect(state.boardOpen).toBe(false);
    expect(state.boardView).toBe('status');
    expect(state.taskDialog).toBeNull();
    expect(state.dragTaskId).toBeNull();
    expect(state.dropTargetAgentId).toBeNull();
    expect(state.taskPhases).toEqual({});
  });

  it('toggleBoard opens and closes the board', () => {
    const store = createOfficeStore({ viewport });
    store.getState().toggleBoard();
    expect(store.getState().boardOpen).toBe(true);
    store.getState().toggleBoard();
    expect(store.getState().boardOpen).toBe(false);
  });

  it('setBoardView switches between the status and network views', () => {
    const store = createOfficeStore({ viewport });
    store.getState().setBoardView('network');
    expect(store.getState().boardView).toBe('network');
    store.getState().setBoardView('status');
    expect(store.getState().boardView).toBe('status');
  });

  it('openNewTask opens the "new" dialog and the board if it was closed', () => {
    const store = createOfficeStore({ viewport });
    store.getState().openNewTask();
    expect(store.getState().taskDialog).toEqual({ kind: 'new' });
    expect(store.getState().boardOpen).toBe(true);
  });

  it('openTaskDetail opens the detail of a task and closeTaskDialog closes it', () => {
    const store = createOfficeStore({ viewport });
    store.getState().openTaskDetail('t-1');
    expect(store.getState().taskDialog).toEqual({ kind: 'detail', taskId: 't-1' });
    store.getState().closeTaskDialog();
    expect(store.getState().taskDialog).toBeNull();
  });

  it('tracks the dragged card and the agent under the pointer, and clears both on drag end', () => {
    const store = createOfficeStore({ viewport });
    store.getState().startTaskDrag('t-1');
    expect(store.getState().dragTaskId).toBe('t-1');
    store.getState().setDropTarget('copywriter');
    expect(store.getState().dropTargetAgentId).toBe('copywriter');
    store.getState().setDropTarget(null);
    expect(store.getState().dropTargetAgentId).toBeNull();
    store.getState().setDropTarget('scriptwriter');
    store.getState().endTaskDrag();
    expect(store.getState().dragTaskId).toBeNull();
    expect(store.getState().dropTargetAgentId).toBeNull();
  });

  it('ignores a drop target for an agent that is not in the team', () => {
    const store = createOfficeStore({ viewport });
    store.getState().setDropTarget('nobody');
    expect(store.getState().dropTargetAgentId).toBeNull();
  });

  it('setTaskPhases replaces the visual phase of each task', () => {
    const store = createOfficeStore({ viewport });
    store.getState().setTaskPhases({ 't-1': { kind: 'to_desk' } });
    expect(store.getState().taskPhases).toEqual({ 't-1': { kind: 'to_desk' } });
    store.getState().setTaskPhases({ 't-1': { kind: 'working', ms: 120 } });
    expect(store.getState().taskPhases).toEqual({ 't-1': { kind: 'working', ms: 120 } });
  });

  it('isModalOpen is true with any task dialog and false with only the board open', () => {
    const store = createOfficeStore({ viewport });
    store.getState().toggleBoard();
    expect(store.getState().isModalOpen()).toBe(false);
    store.getState().openNewTask();
    expect(store.getState().isModalOpen()).toBe(true);
    store.getState().openTaskDetail('t-1');
    expect(store.getState().isModalOpen()).toBe(true);
    store.getState().closeTaskDialog();
    expect(store.getState().isModalOpen()).toBe(false);
  });
});
