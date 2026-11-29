import { useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

/** Server state is retried by the user ("Reintentar"), never automatically (research R7). */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

interface AppProvidersProps {
  readonly children: ReactNode;
  /** Tests pass their own client; the app creates one on first render. */
  readonly queryClient?: QueryClient;
}

export function AppProviders({ children, queryClient }: AppProvidersProps) {
  const [ownClient] = useState(createQueryClient);
  return <QueryClientProvider client={queryClient ?? ownClient}>{children}</QueryClientProvider>;
}
