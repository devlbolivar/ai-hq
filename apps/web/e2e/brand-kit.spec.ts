import { expect, test } from '@playwright/test';

/**
 * Brand kit e2e (003). Project `brand-kit`: runs after `chromium` against the same server, so the
 * 001–002 e2e always see an empty database (research R10). Tests are serial and set their state
 * through the real API.
 */
test.describe.configure({ mode: 'serial' });

test.describe('brand kit', () => {
  test('first run: the server behind the preview proxy has no brand kit', async ({ request }) => {
    const response = await request.get('/api/brand-kit');
    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual({ state: 'missing' });
  });
});
