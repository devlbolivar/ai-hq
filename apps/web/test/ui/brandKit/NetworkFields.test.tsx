import { afterEach, describe, expect, it, vi } from 'vitest';
import { useReducer } from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EMPTY_BRAND_KIT, validateBrandKit, type BrandKit } from '@ai-hq/domain';
import { draftKit, draftReducer, initDraft } from '../../../src/ui/brandKit/draft';
import { NetworkFields } from '../../../src/ui/brandKit/NetworkFields';
import { NETWORK_COLORS } from '../../../src/render/palette';

afterEach(cleanup);

const KIT: BrandKit = {
  ...EMPTY_BRAND_KIT,
  networks: {
    ...EMPTY_BRAND_KIT.networks,
    instagram: {
      active: true,
      handle: '@mi.marca',
      objective: 'community',
      frequency: 4,
      formats: ['reel', 'carousel'],
    },
    tiktok: { active: true, handle: '@mi.marca', objective: 'reach', frequency: 3, formats: [] },
  },
};

function Harness({ initial, onKit }: { initial: BrandKit; onKit?: (kit: BrandKit) => void }) {
  const [state, dispatch] = useReducer(draftReducer, initial, initDraft);
  onKit?.(draftKit(state));
  return (
    <NetworkFields state={state} dispatch={dispatch} issues={validateBrandKit(draftKit(state))} />
  );
}

function setup(initial: BrandKit = KIT) {
  const onKit = vi.fn<(kit: BrandKit) => void>();
  render(<Harness initial={initial} onKit={onKit} />);
  const lastKit = () => onKit.mock.calls.at(-1)![0];
  return { user: userEvent.setup(), lastKit };
}

describe('NetworkFields (US2, FR-009–FR-012, FR-017)', () => {
  it('shows the 5 networks with name, own color and status', () => {
    setup();
    const names = ['Instagram', 'TikTok', 'YouTube', 'LinkedIn', 'X'];
    for (const name of names) expect(screen.getByRole('group', { name })).toBeTruthy();
    const instagram = screen.getByRole('group', { name: 'Instagram' });
    const swatch = instagram.querySelector('[data-network="instagram"]') as HTMLElement;
    expect(swatch.style.backgroundColor).toBeTruthy();
    expect(NETWORK_COLORS.instagram).toBeTruthy();
    expect(within(instagram).getByText('Lista')).toBeTruthy();
    expect(
      within(screen.getByRole('group', { name: 'TikTok' })).getByText(
        'No disponible: formatos preferidos',
      ),
    ).toBeTruthy();
    expect(
      within(screen.getByRole('group', { name: 'YouTube' })).getByText('Inactiva'),
    ).toBeTruthy();
  });

  it('activates a network with its "Usar …" checkbox', async () => {
    const { user, lastKit } = setup(EMPTY_BRAND_KIT);
    const box = screen.getByRole('checkbox', { name: 'Usar LinkedIn' }) as HTMLInputElement;
    expect(box.checked).toBe(false);
    await user.click(box);
    expect(lastKit().networks.linkedin.active).toBe(true);
  });

  it('edits handle, objective (with an empty option) and frequency (empty allowed)', async () => {
    const { user, lastKit } = setup();
    const handle = screen.getByRole('textbox', { name: 'Instagram: handle' });
    await user.clear(handle);
    await user.type(handle, 'otra');
    expect(lastKit().networks.instagram.handle).toBe('otra');

    const objective = screen.getByRole('combobox', {
      name: 'Instagram: objetivo',
    }) as HTMLSelectElement;
    expect([...objective.options].map((o) => o.text)).toEqual([
      '—',
      'Alcance',
      'Comunidad',
      'Tráfico',
      'Leads',
      'Ventas',
      'Autoridad',
    ]);
    await user.selectOptions(objective, 'Ventas');
    expect(lastKit().networks.instagram.objective).toBe('sales');
    await user.selectOptions(objective, '—');
    expect(lastKit().networks.instagram.objective).toBeNull();

    const frequency = screen.getByRole('spinbutton', {
      name: 'Instagram: publicaciones por semana',
    });
    await user.clear(frequency);
    expect(lastKit().networks.instagram.frequency).toBeNull();
    await user.type(frequency, '7');
    expect(lastKit().networks.instagram.frequency).toBe(7);
  });

  it('offers only the formats of each network', async () => {
    const { user, lastKit } = setup();
    const formats = (name: string) =>
      within(screen.getByRole('group', { name: `${name}: formatos preferidos` }))
        .getAllByRole('checkbox')
        .map((box) => box.getAttribute('aria-label') ?? box.parentElement?.textContent);
    expect(formats('Instagram')).toEqual(['Reel', 'Carrusel', 'Story', 'Post']);
    expect(formats('TikTok')).toEqual(['Short', 'Carrusel']);
    expect(formats('YouTube')).toEqual(['Video', 'Short', 'Post']);
    expect(formats('LinkedIn')).toEqual(['Post', 'Carrusel', 'Video']);
    expect(formats('X')).toEqual(['Post', 'Hilo', 'Video']);
    await user.click(
      within(screen.getByRole('group', { name: 'TikTok: formatos preferidos' })).getByRole(
        'checkbox',
        {
          name: 'Short',
        },
      ),
    );
    expect(lastKit().networks.tiktok.formats).toEqual(['short']);
  });

  it('keeps the data of a network when it is deactivated', async () => {
    const { user, lastKit } = setup();
    await user.click(screen.getByRole('checkbox', { name: 'Usar Instagram' }));
    expect(lastKit().networks.instagram).toEqual({ ...KIT.networks.instagram, active: false });
    expect(
      (screen.getByRole('textbox', { name: 'Instagram: handle' }) as HTMLInputElement).value,
    ).toBe('@mi.marca');
  });

  it('shows each error next to its field', async () => {
    const { user } = setup();
    const frequency = screen.getByRole('spinbutton', {
      name: 'Instagram: publicaciones por semana',
    });
    await user.clear(frequency);
    await user.type(frequency, '22');
    expect(frequency.getAttribute('aria-invalid')).toBe('true');
    const errorId = frequency.getAttribute('aria-describedby')!;
    expect(document.getElementById(errorId)?.textContent).toMatch(/1.*21|21/);
    // The error is described, not part of the accessible name.
    expect(screen.getByRole('spinbutton', { name: 'Instagram: publicaciones por semana' })).toBe(
      frequency,
    );
    const handle = screen.getByRole('textbox', { name: 'X: handle' });
    await user.type(handle, 'mi marca');
    expect(handle.getAttribute('aria-invalid')).toBe('true');
  });
});
