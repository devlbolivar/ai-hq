import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ListField, type ListFieldProps } from '../../../src/ui/brandKit/ListField';

afterEach(cleanup);

function setup(overrides: Partial<ListFieldProps> = {}) {
  const props: ListFieldProps = {
    label: 'Pilares de contenido',
    itemLabel: 'Pilar',
    addLabel: 'Añadir pilar',
    path: 'pillars',
    items: ['Recetas', 'Trucos'],
    max: 3,
    maxLength: 60,
    onChange: vi.fn(),
    onAdd: vi.fn(),
    onRemove: vi.fn(),
    onMove: vi.fn(),
    ...overrides,
  };
  render(<ListField {...props} />);
  return { props, user: userEvent.setup() };
}

describe('ListField (ui-contract "Formulario")', () => {
  it('renders a named group with one labelled textbox per item, in order', () => {
    setup();
    const group = screen.getByRole('group', { name: 'Pilares de contenido' });
    const boxes = within(group).getAllByRole('textbox');
    expect(boxes.map((b) => (b as HTMLInputElement).value)).toEqual(['Recetas', 'Trucos']);
    expect(screen.getByRole('textbox', { name: 'Pilar 1' })).toBe(boxes[0]);
    expect(screen.getByRole('textbox', { name: 'Pilar 2' })).toBe(boxes[1]);
    expect(boxes[0]!.getAttribute('data-field')).toBe('pillars.0');
    // Over-long text is not cut: the counter and the validation report it (FR-006, FR-008).
    expect(boxes[0]!.getAttribute('maxlength')).toBeNull();
  });

  it('reports edits with the item index', async () => {
    const { props, user } = setup({ items: [''] });
    await user.type(screen.getByRole('textbox', { name: 'Pilar 1' }), 'R');
    expect(props.onChange).toHaveBeenCalledWith(0, 'R');
  });

  it('adds, removes and moves items with accessible buttons', async () => {
    const { props, user } = setup();
    await user.click(screen.getByRole('button', { name: 'Añadir pilar' }));
    expect(props.onAdd).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Quitar Pilar 2' }));
    expect(props.onRemove).toHaveBeenCalledWith(1);
    await user.click(screen.getByRole('button', { name: 'Subir Pilar 2' }));
    expect(props.onMove).toHaveBeenCalledWith(1, -1);
    await user.click(screen.getByRole('button', { name: 'Bajar Pilar 1' }));
    expect(props.onMove).toHaveBeenCalledWith(0, 1);
  });

  it('cannot move the first item up nor the last one down', () => {
    setup();
    expect(
      (screen.getByRole('button', { name: 'Subir Pilar 1' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByRole('button', { name: 'Bajar Pilar 2' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('disables "Añadir" at the maximum number of items', () => {
    setup({ items: ['a', 'b', 'c'] });
    expect(
      (screen.getByRole('button', { name: 'Añadir pilar' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('shows a character counter per item', () => {
    setup();
    const box = screen.getByRole('textbox', { name: 'Pilar 1' });
    const described = box.getAttribute('aria-describedby') ?? '';
    const counter = described
      .split(' ')
      .map((id) => document.getElementById(id))
      .find((el) => el?.textContent === '7/60');
    expect(counter).toBeTruthy();
  });

  it('links an error and a warning to their item', () => {
    setup({
      errors: new Map([[1, 'Pilar 2: repetido']]),
      warnings: new Map([[0, 'Contiene la palabra prohibida «gratis»']]),
    });
    const second = screen.getByRole('textbox', { name: 'Pilar 2' });
    expect(second.getAttribute('aria-invalid')).toBe('true');
    const describedBy = (el: HTMLElement) =>
      (el.getAttribute('aria-describedby') ?? '')
        .split(' ')
        .map((id) => document.getElementById(id)?.textContent);
    expect(describedBy(second)).toContain('Pilar 2: repetido');
    const first = screen.getByRole('textbox', { name: 'Pilar 1' });
    expect(first.getAttribute('aria-invalid')).toBeNull();
    expect(describedBy(first)).toContain('Contiene la palabra prohibida «gratis»');
  });

  it('uses a multi-line textbox when asked', () => {
    setup({ multiline: true });
    expect(screen.getByRole('textbox', { name: 'Pilar 1' }).tagName).toBe('TEXTAREA');
  });

  it('shows a value with line breaks in a multi-line textbox, so nothing is lost', () => {
    setup({ items: ['Café\nTé'] });
    const box = screen.getByRole('textbox', { name: 'Pilar 1' }) as HTMLTextAreaElement;
    expect(box.tagName).toBe('TEXTAREA');
    expect(box.value).toBe('Café\nTé');
  });

  it('counts past the maximum instead of cutting the text', () => {
    setup({ items: ['x'.repeat(61)] });
    const box = screen.getByRole('textbox', { name: 'Pilar 1' }) as HTMLInputElement;
    expect(box.value).toHaveLength(61);
    expect(screen.getByText('61/60')).toBeTruthy();
  });
});
