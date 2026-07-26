export function parseAssertionTimestamp(value: unknown): number | undefined {
  if (typeof value === "number") {
    return Number.isFinite(value) && Math.abs(value) <= 8_640_000_000_000_000
      ? value
      : undefined;
  }
  if (typeof value !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) {
    return undefined;
  }
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return undefined;
  const [, year, month, day] = /^(\d{4})-(\d{2})-(\d{2})/.exec(value) ?? [];
  const calendarProbe = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  return calendarProbe.getUTCFullYear() === Number(year) &&
    calendarProbe.getUTCMonth() + 1 === Number(month) &&
    calendarProbe.getUTCDate() === Number(day)
    ? parsed
    : undefined;
}
