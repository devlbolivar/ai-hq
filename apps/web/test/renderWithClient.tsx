import type { ReactElement } from 'react';
import { render, type RenderResult } from '@testing-library/react';
import type { QueryClient } from '@tanstack/react-query';
import { AppProviders, createQueryClient } from '../src/AppProviders';

/** Renders `ui` inside `AppProviders` with a new QueryClient (retries off) for each call. */
export function renderWithClient(ui: ReactElement): RenderResult & { client: QueryClient } {
  const client = createQueryClient();
  return { ...render(<AppProviders queryClient={client}>{ui}</AppProviders>), client };
}
