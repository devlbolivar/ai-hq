import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { QueryClient, useQueryClient } from '@tanstack/react-query';
import { AppProviders } from '../src/AppProviders';
import { renderWithClient } from './renderWithClient';

afterEach(cleanup);

function ClientProbe({ onClient }: { onClient: (client: QueryClient) => void }) {
  onClient(useQueryClient());
  return <p>probe</p>;
}

describe('AppProviders (research R8)', () => {
  it('provides the QueryClient it receives', () => {
    const client = new QueryClient();
    let seen: QueryClient | null = null;
    render(
      <AppProviders queryClient={client}>
        <ClientProbe onClient={(c) => (seen = c)} />
      </AppProviders>,
    );
    expect(screen.getByText('probe')).toBeTruthy();
    expect(seen).toBe(client);
  });

  it('creates its own client without automatic query retries when none is given', () => {
    let seen: QueryClient | null = null;
    render(
      <AppProviders>
        <ClientProbe onClient={(c) => (seen = c)} />
      </AppProviders>,
    );
    expect(seen).toBeInstanceOf(QueryClient);
    expect(seen!.getDefaultOptions().queries?.retry).toBe(false);
  });

  it('keeps the same client across re-renders', () => {
    const seen: QueryClient[] = [];
    const { rerender } = render(
      <AppProviders>
        <ClientProbe onClient={(c) => seen.push(c)} />
      </AppProviders>,
    );
    rerender(
      <AppProviders>
        <ClientProbe onClient={(c) => seen.push(c)} />
      </AppProviders>,
    );
    expect(seen[0]).toBe(seen[1]);
  });
});

describe('renderWithClient', () => {
  it('renders with a fresh client per call, retries off', () => {
    const first = renderWithClient(<p>uno</p>);
    first.unmount();
    const second = renderWithClient(<p>dos</p>);
    expect(second.client).not.toBe(first.client);
    expect(second.client.getDefaultOptions().queries?.retry).toBe(false);
    expect(second.client.getDefaultOptions().mutations?.retry).toBe(false);
  });
});
