import { afterAll, afterEach, beforeAll } from 'vitest';
import { server } from './msw/server';

/**
 * jsdom does not implement `HTMLDialogElement.showModal`/`close` (research R14). This minimal stub
 * toggles `open` and fires `close` so the agent editor can be tested with Testing Library.
 */
if (typeof HTMLDialogElement !== 'undefined' && !HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    if (!this.open) return;
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
}

/**
 * MSW answers the AI HQ API in component tests (003, research R8): unhandled requests fail the test
 * and per-test overrides (`server.use`) are dropped after each case. MSW 3 names the option
 * `onUnhandledFrame` (`onUnhandledRequest` in MSW 2).
 */
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());
