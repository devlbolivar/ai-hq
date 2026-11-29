import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../src/App';

// Pixi needs WebGL, which jsdom lacks; the canvas is covered by e2e (research R10).
vi.mock('../src/render/OfficeCanvas', () => ({ OfficeCanvas: () => null }));

afterEach(cleanup);

describe('App', () => {
  it('renders the office heading', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: 'AI HQ — Marketing' })).toBeTruthy();
  });

  it('shows the "Brand kit" button in the bottom-right column, above "Recentrar" (003, FR-030)', () => {
    render(<App />);
    const button = screen.getByRole('button', { name: 'Brand kit' });
    const column = button.closest('[data-testid="brand-kit-column"]');
    expect(column).toBeTruthy();
    expect(column!.className).toContain('right-4');
  });

  it('shows the "Tablero" button in the same column and mounts the board (004, FR-028)', async () => {
    render(<App />);
    const button = screen.getByRole('button', { name: 'Tablero' });
    expect(button.closest('[data-testid="brand-kit-column"]')).toBeTruthy();
    await userEvent.click(button);
    expect(screen.getByRole('region', { name: 'Tablero de contenido' })).toBeTruthy();
    await userEvent.click(button);
  });
});
