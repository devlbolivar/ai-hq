import { http, HttpResponse } from 'msw';

/** Default API answers for component tests: a first run without brand kit (research R8). */
export const handlers = [
  http.get('/api/brand-kit', () => HttpResponse.json({ state: 'missing' })),
  // 004: no content tasks yet (tests that need them use `fakeTaskServer`).
  http.get('/api/tasks', () => HttpResponse.json({ tasks: [] })),
];
