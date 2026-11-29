import { http, HttpResponse } from 'msw';

/** Default API answers for component tests: a first run without brand kit (research R8). */
export const handlers = [http.get('/api/brand-kit', () => HttpResponse.json({ state: 'missing' }))];
