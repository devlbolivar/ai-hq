/** The part of a Zod schema the client needs (the web does not depend on zod directly). */
export interface Schema<T> {
  safeParse(value: unknown): { success: true; data: T } | { success: false };
}

/** Failed request: network error, unexpected status or a body that breaks the contract. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** Same-origin URL of an API path (Vite proxies `/api` to the server, research R9). */
export function apiUrl(path: string): URL {
  return new URL(path, window.location.href);
}

export interface ApiResponse {
  readonly status: number;
  readonly body: unknown;
}

/** Sends a request and reads its JSON body; never trusts it until a schema parses it. */
export async function request(path: string, init?: RequestInit): Promise<ApiResponse> {
  let response: Response;
  try {
    response = await fetch(apiUrl(path), init);
  } catch {
    throw new ApiError('No se pudo conectar con el servidor', null);
  }
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  return { status: response.status, body };
}

/** Validates a response body with its shared Zod schema (constitución, "Contratos"). */
export function parseBody<T>(schema: Schema<T>, { status, body }: ApiResponse): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new ApiError('Respuesta del servidor fuera de contrato', status);
  return parsed.data;
}
