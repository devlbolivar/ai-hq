/**
 * Known fake value put in the secret variables of the e2e build (constitución IV, research R10a):
 * `secrets.spec.ts` fails if it ever reaches the client bundle. It is not a real key.
 */
export const SECRET_SENTINEL = 'aihq-secret-sentinel-3f9c1e7a-do-not-ship';
