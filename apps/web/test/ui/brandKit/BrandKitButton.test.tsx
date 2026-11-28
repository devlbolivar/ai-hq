import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createOfficeStore } from '../../../src/state/store';
import { BrandKitButton } from '../../../src/ui/brandKit/BrandKitButton';

afterEach(cleanup);

const newStore = () => createOfficeStore({ viewport: { width: 1280, height: 800 }, paused: true });

describe('BrandKitButton (FR-030, ui-contract "Ubicación")', () => {
  it('is a button named "Brand kit" marked as a UI control', () => {
    render(<BrandKitButton store={newStore()} />);
    expect(screen.getByRole('button', { name: 'Brand kit' }).hasAttribute('data-ui-control')).toBe(
      true,
    );
  });

  it('opens the brand kit form focused on Nicho', async () => {
    const store = newStore();
    render(<BrandKitButton store={store} />);
    await userEvent.click(screen.getByRole('button', { name: 'Brand kit' }));
    expect(store.getState().brandKitOpen).toBe(true);
    expect(store.getState().brandKitFocus).toBe('default');
  });
});
