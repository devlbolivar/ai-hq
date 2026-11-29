import { useEffect, useState } from 'react';

/** Local calendar date `YYYY-MM-DD` (research R11). */
export function localToday(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Wall clock for "hace 5 min" and "Vencida", refreshed every `everyMs`. */
export function useClock(everyMs = 30_000): { nowMs: number; today: string } {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return { nowMs, today: localToday(new Date(nowMs)) };
}
