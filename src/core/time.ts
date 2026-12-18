// Times as records are written, and the bundle's time zone (ADR-112).
// No import: the bundle's settings read it (ADR-132).

// A time to the second, as records are written: in UTC
// (2026-11-10T01:00:00Z), or with the UTC offset of `like`, a datetime
// written before (2026-11-10T10:00:00+09:00), so that a time moved past a
// record keeps the offset the write began with (ADR-112).
export function isoSeconds(time: Date | number, like?: string): string {
  const offset = like?.match(/([+-])(\d{2}):?(\d{2})$/);
  if (offset === null || offset === undefined) {
    return `${new Date(time).toISOString().slice(0, 19)}Z`;
  }
  const [, sign, h, m] = offset;
  const minutes = (sign === "-" ? -1 : 1) * (Number(h) * 60 + Number(m));
  const local = new Date(new Date(time).getTime() + minutes * 60_000);
  return `${local.toISOString().slice(0, 19)}${sign}${h}:${m}`;
}

// The UTC offset of `timeZone` (an IANA name) at `time`, as +09:00, or
// null when the name is not one this runtime knows.
export function zoneOffset(
  timeZone: string,
  time: Date | number,
): string | null {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).formatToParts(new Date(time));
  } catch {
    return null;
  }
  const n = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value ?? Number.NaN);
  const wall = Date.UTC(
    n("year"),
    n("month") - 1,
    n("day"),
    n("hour"),
    n("minute"),
    n("second"),
  );
  const seconds = Math.floor(new Date(time).getTime() / 1000) * 1000;
  const minutes = Math.round((wall - seconds) / 60_000);
  if (!Number.isFinite(minutes)) return null;
  const abs = Math.abs(minutes);
  const pad = (v: number) => String(v).padStart(2, "0");
  return `${minutes < 0 ? "-" : "+"}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

// Now, or `time`, to the second in the bundle's time zone (adaptrace.yml's
// timezone, ADR-112), or in UTC without one.
export function zonedSeconds(
  timeZone: string | undefined,
  time: Date | number = new Date(),
): string {
  const offset = timeZone === undefined ? null : zoneOffset(timeZone, time);
  // UTC itself is written with Z, as without a time zone.
  return offset === null || timeZone === "UTC"
    ? isoSeconds(time)
    : isoSeconds(time, offset);
}

// YYYY-MM-DD in the bundle's time zone, or the machine's without one: the
// log.md heading (ADR-112).
export function zonedDate(timeZone: string | undefined, now: Date): string {
  if (timeZone !== undefined && zoneOffset(timeZone, now) !== null) {
    return zonedSeconds(timeZone, now).slice(0, 10);
  }
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

// A real calendar day: Date.parse would turn 2026-02-30 into March 2.
export function realDay(t: string): boolean {
  const [y, m, d] = t.slice(0, 10).split("-").map(Number);
  if (y === undefined || m === undefined || d === undefined) return false;
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}
