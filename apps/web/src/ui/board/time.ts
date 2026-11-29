const CIVIL_DATE = new Intl.DateTimeFormat('es', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

/** `YYYY-MM-DD` (a civil date, no zone; research R11) as "1 dic 2026". */
export function formatCivilDate(date: string): string {
  return CIVIL_DATE.format(new Date(`${date}T00:00:00Z`)).replace('.', '');
}

/** Scheduled date with its optional `HH:MM` time: "1 dic 2026, 09:30". */
export function formatSchedule(schedule: { date: string; time: string | null }): string {
  const date = formatCivilDate(schedule.date);
  return schedule.time ? `${date}, ${schedule.time}` : date;
}

/** Time since an ISO instant, for "tiempo en el estado actual" (FR-010). */
export function elapsedLabel(sinceIso: string, nowMs: number): string {
  const minutes = Math.floor((nowMs - Date.parse(sinceIso)) / 60_000);
  if (minutes < 1) return 'ahora';
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;
  return `hace ${Math.floor(hours / 24)} d`;
}
