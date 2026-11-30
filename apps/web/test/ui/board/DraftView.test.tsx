import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import type { DraftOutput } from '@ai-hq/domain';
import { NETWORK_COLORS } from '../../../src/render/palette';
import { DraftView } from '../../../src/ui/board/DraftView';
import { PhonePreview } from '../../../src/ui/board/PhonePreview';

afterEach(cleanup);

describe('PhonePreview (FR-023, ui-contract "Vista previa", constitución VIII)', () => {
  it('is a figure named after the network with its color, name and handle', () => {
    render(
      <PhonePreview platform="instagram" handle="@marca">
        <p>contenido</p>
      </PhonePreview>,
    );
    const figure = screen.getByRole('figure', { name: 'Vista previa en Instagram' });
    const header = within(figure).getByTestId('phone-header');
    expect(header.style.getPropertyValue('--network-color')).toBe(NETWORK_COLORS.instagram);
    expect(within(header).getByText('Instagram')).toBeTruthy();
    expect(within(header).getByText('@marca')).toBeTruthy();
    expect(within(figure).getByText('contenido')).toBeTruthy();
  });

  it('omits the handle when the brand kit has none, and uses no images (no official logos)', () => {
    render(
      <PhonePreview platform="x" handle={null}>
        <p>hola</p>
      </PhonePreview>,
    );
    const figure = screen.getByRole('figure', { name: 'Vista previa en X' });
    expect(within(figure).queryByText(/^@/)).toBeNull();
    expect(figure.querySelector('img, svg image')).toBeNull();
  });
});

describe('DraftView (data-model.md DraftOutput)', () => {
  it('text: the text, the hashtags and the media ratio when there is one', () => {
    const draft: DraftOutput = {
      kind: 'text',
      text: 'Hola\nmundo',
      hashtags: ['#otoño', '#reel'],
      aspectRatio: '4:5',
    };
    render(<DraftView platform="instagram" draft={draft} />);
    expect(screen.getByText(/Hola\s+mundo/)).toBeTruthy();
    expect(screen.getByText('#otoño #reel')).toBeTruthy();
    expect(screen.getByText('Ratio 4:5')).toBeTruthy();
  });

  it('text without media shows no ratio and no empty hashtag line', () => {
    const draft: DraftOutput = { kind: 'text', text: 'Post', hashtags: [], aspectRatio: null };
    render(<DraftView platform="linkedin" draft={draft} />);
    expect(screen.queryByText(/Ratio/)).toBeNull();
    expect(screen.queryByText(/#/)).toBeNull();
  });

  it('thread: an ordered list of numbered posts and the hashtags', () => {
    const draft: DraftOutput = {
      kind: 'thread',
      posts: ['Uno', 'Dos', 'Tres'],
      hashtags: ['#hilo'],
    };
    render(<DraftView platform="x" draft={draft} />);
    const list = screen.getByRole('list', { name: 'Posts del hilo' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['1/3Uno', '2/3Dos', '3/3Tres']);
    expect(screen.getByText('#hilo')).toBeTruthy();
  });

  it('video: title on YouTube, hook, numbered parts, CTA, duration, ratio, caption, hashtags', () => {
    const draft: DraftOutput = {
      kind: 'video',
      title: 'Título del video',
      hook: 'Gancho',
      beats: ['Parte A', 'Parte B'],
      cta: 'Suscríbete',
      durationSec: 90,
      aspectRatio: '16:9',
      caption: 'Texto de la descripción',
      hashtags: ['#yt'],
    };
    render(<DraftView platform="youtube" draft={draft} />);
    expect(screen.getByText('Título del video')).toBeTruthy();
    expect(screen.getByText('Gancho')).toBeTruthy();
    const parts = screen.getByRole('list', { name: 'Partes' });
    expect(
      within(parts)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Parte A', 'Parte B']);
    expect(screen.getByText('Suscríbete')).toBeTruthy();
    expect(screen.getByText('Duración 90 s · Ratio 16:9')).toBeTruthy();
    expect(screen.getByText('Descripción')).toBeTruthy();
    expect(screen.getByText('Texto de la descripción')).toBeTruthy();
    expect(screen.getByText('#yt')).toBeTruthy();
  });

  it('video outside YouTube has no title row', () => {
    const draft: DraftOutput = {
      kind: 'video',
      title: '',
      hook: 'Gancho',
      beats: ['A'],
      cta: 'CTA',
      durationSec: 30,
      aspectRatio: '9:16',
      caption: '',
      hashtags: [],
    };
    render(<DraftView platform="tiktok" draft={draft} />);
    expect(screen.queryByText('Título')).toBeNull();
    expect(screen.getByText('Duración 30 s · Ratio 9:16')).toBeTruthy();
  });

  it('carousel: one item per slide with title and body, then ratio, caption and hashtags', () => {
    const draft: DraftOutput = {
      kind: 'carousel',
      slides: [
        { title: 'Portada', body: 'Intro' },
        { title: '', body: 'Solo cuerpo' },
      ],
      aspectRatio: '1:1',
      caption: 'Pie',
      hashtags: ['#c'],
    };
    render(<DraftView platform="instagram" draft={draft} />);
    const slides = screen.getByRole('list', { name: 'Slides' });
    const items = within(slides).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(within(items[0]!).getByText('Slide 1')).toBeTruthy();
    expect(within(items[0]!).getByText('Portada')).toBeTruthy();
    expect(within(items[1]!).getByText('Solo cuerpo')).toBeTruthy();
    expect(screen.getByText('Ratio 1:1')).toBeTruthy();
    expect(screen.getByText('Pie')).toBeTruthy();
  });
});
