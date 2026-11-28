import type { IssuePath } from '@ai-hq/domain';

/** Key of a brand kit path as used by `data-field` and the error maps ("networks.x.handle"). */
export function pathKey(path: IssuePath): string {
  return path.join('.');
}

/** First message per path, so each field shows one error (research R12). */
export function messagesByPath(
  items: readonly { readonly path: IssuePath; readonly message: string }[],
): ReadonlyMap<string, string> {
  const map = new Map<string, string>();
  for (const { path, message } of items) {
    const key = pathKey(path);
    if (!map.has(key)) map.set(key, message);
  }
  return map;
}

/** Messages of the items of a list, by index (`pillars.2` → 2). */
export function itemMessages(
  messages: ReadonlyMap<string, string>,
  list: string,
): ReadonlyMap<number, string> {
  const map = new Map<number, string>();
  const prefix = `${list}.`;
  for (const [key, message] of messages) {
    if (!key.startsWith(prefix)) continue;
    const rest = key.slice(prefix.length);
    if (/^\d+$/.test(rest)) map.set(Number(rest), message);
  }
  return map;
}
