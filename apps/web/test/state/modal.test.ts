import { describe, expect, it } from 'vitest';
import { createOfficeStore } from '../../src/state/store';

const viewport = { width: 1280, height: 800 };
const newStore = () => createOfficeStore({ viewport, paused: true });

describe('003 modals in the store (ui-contract "Formulario")', () => {
  it('starts with no brand kit form and no context dialog open', () => {
    const state = newStore().getState();
    expect(state.brandKitOpen).toBe(false);
    expect(state.contextAgentId).toBeNull();
    expect(state.isModalOpen()).toBe(false);
  });

  it('opens and closes the brand kit form, focusing Nicho by default', () => {
    const store = newStore();
    store.getState().openBrandKit();
    expect(store.getState().brandKitOpen).toBe(true);
    expect(store.getState().brandKitFocus).toBe('default');
    store.getState().closeBrandKit();
    expect(store.getState().brandKitOpen).toBe(false);
  });

  it('remembers that the form was opened to complete what is missing', () => {
    const store = newStore();
    store.getState().openBrandKit('missing');
    expect(store.getState().brandKitFocus).toBe('missing');
  });

  it('opens and closes the context of an existing agent, keeping the selection', () => {
    const store = newStore();
    store.getState().select('copywriter');
    store.getState().openContext('copywriter');
    expect(store.getState().contextAgentId).toBe('copywriter');
    store.getState().closeContext();
    expect(store.getState().contextAgentId).toBeNull();
    expect(store.getState().selection.agentId).toBe('copywriter');
  });

  it('ignores the context of an unknown agent', () => {
    const store = newStore();
    store.getState().openContext('nobody');
    expect(store.getState().contextAgentId).toBeNull();
  });

  it('opening the form from the context closes the context (one 003 modal at a time)', () => {
    const store = newStore();
    store.getState().openContext('copywriter');
    store.getState().openBrandKit('missing');
    expect(store.getState().contextAgentId).toBeNull();
    expect(store.getState().brandKitOpen).toBe(true);
  });

  it('isModalOpen() is true with the editor, the brand kit form or the context open', () => {
    const store = newStore();
    store.getState().openEditor('copywriter');
    expect(store.getState().isModalOpen()).toBe(true);
    store.getState().closeEditor();
    expect(store.getState().isModalOpen()).toBe(false);

    store.getState().openBrandKit();
    expect(store.getState().isModalOpen()).toBe(true);
    store.getState().closeBrandKit();

    store.getState().openContext('copywriter');
    expect(store.getState().isModalOpen()).toBe(true);
    store.getState().closeContext();
    expect(store.getState().isModalOpen()).toBe(false);
  });
});
