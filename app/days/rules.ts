/**
 * The rules of a day. The app and the server both use this file, and nothing
 * else decides what counts. A streak is always worked out from the dates that
 * were logged; no counter is stored.
 *
 * Dates are plain "2027-01-31" texts: the challenge day, not a moment.
 */
export const JOURNEY = 100;
export const STAGE = 10;
/** A challenge day runs from 3 a.m. to 3 a.m., so a late night still counts. */
const TURNS_AT = 3;
/** How long a log made without a connection may take to arrive. */
export const OFFLINE_HOURS = 72;
const HOUR = 3_600_000;

export type Day = string;

export function addDays(day: Day, count: number): Day {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + count)).toISOString().slice(0, 10);
}

export function daysBetween(from: Day, to: Day): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / (24 * HOUR));
}

export function isDay(value: unknown): value is Day {
  return typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && addDays(value, 0) === value;
}

export function isZone(value: unknown): value is string {
  if (typeof value !== "string" || !value || value.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

const clocks = new Map<string, Intl.DateTimeFormat>();
function clock(zone: string): Intl.DateTimeFormat {
  let found = clocks.get(zone);
  if (!found) {
    found = new Intl.DateTimeFormat("en-CA", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit" });
    clocks.set(zone, found);
  }
  return found;
}

/** The challenge day it is at a moment, read off the wall clock so summer time cannot shift it. */
export function dayAt(moment: number, zone: string): Day {
  const part: Record<string, string> = {};
  for (const { type, value } of clock(zone).formatToParts(moment)) part[type] = value;
  const date = `${part.year}-${part.month}-${part.day}`;
  return Number(part.hour) < TURNS_AT ? addDays(date, -1) : date;
}

/** Someone who has just travelled is judged by whichever place gives them more time. */
function span(moment: number, zones: readonly string[]): { earliest: Day; latest: Day } {
  const days = zones.map((zone) => dayAt(moment, zone)).sort();
  return { earliest: days[0], latest: days[days.length - 1] };
}

/** When a log counts from: when it was made, unless it took too long to arrive or claims the future. */
export function momentOf(madeAt: number, arrivedAt: number): number {
  return madeAt <= arrivedAt && arrivedAt - madeAt <= OFFLINE_HOURS * HOUR ? madeAt : arrivedAt;
}

export type Verdict = { ok: true; late: boolean } | { ok: false; why: "too-late" | "too-early" };

/** Whether a day may be logged at a moment. The first zone is where the person is now. */
export function mayLog(day: Day, moment: number, zones: readonly string[]): Verdict {
  const { earliest, latest } = span(moment, zones);
  if (day > latest) return { ok: false, why: "too-early" };
  if (day < addDays(earliest, -1)) return { ok: false, why: "too-late" };
  return { ok: true, late: day < dayAt(moment, zones[0]) };
}

export type Attempt = {
  /** 1 for the first try, 2 for the second… */
  number: number;
  first: Day;
  /** Dates logged in this attempt. */
  days: Day[];
  state: "active" | "reset" | "complete";
};

export type Standing = {
  today: Day;
  attempts: Attempt[];
  /** The attempt that is still alive, if there is one. */
  current: Attempt | null;
  /** Days of the current attempt that are empty but can still be logged late, before today. */
  open: Day[];
  todayDone: boolean;
  /** What the main button should log, and its number. Null when today is done or the journey is complete. */
  next: { day: Day; number: number } | null;
  /** Every day ever logged, whatever happened to the attempts. */
  total: number;
  complete: boolean;
};

/**
 * Where a journey stands. `missed` holds the days the person said they did not
 * do; such a day breaks the attempt at once.
 */
export function standing(logged: Iterable<Day>, missed: Iterable<Day>, now: number, zones: readonly string[]): Standing {
  const lit = [...new Set(logged)].sort();
  const refused = new Set(missed);
  for (const day of lit) refused.delete(day);
  const today = dayAt(now, zones[0]);
  const { earliest } = span(now, zones);
  /** An empty day can still be saved until the end of the day after it. */
  const canStillLog = (day: Day) => !refused.has(day) && day >= addDays(earliest, -1);
  const joined = (from: Day, to: Day) => {
    for (let day = addDays(from, 1); day < to; day = addDays(day, 1)) if (!canStillLog(day)) return false;
    return true;
  };

  const attempts: Attempt[] = [];
  let run: Attempt | null = null;
  for (const day of lit) {
    if (run && run.state === "active" && joined(run.days[run.days.length - 1], day)) run.days.push(day);
    else {
      if (run && run.state === "active") run.state = "reset";
      run = { number: attempts.length + 1, first: day, days: [day], state: "active" };
      attempts.push(run);
    }
    if (run.days.length === JOURNEY && daysBetween(run.first, day) === JOURNEY - 1) run.state = "complete";
  }

  const done = new Set(lit);
  const complete = run?.state === "complete";
  let open: Day[] = [];
  if (run?.state === "active") {
    // Everything between the first flame and today is lit or still open, or the attempt is over.
    if (!joined(run.days[run.days.length - 1], today) || refused.has(today)) run.state = "reset";
    else for (let day = run.first; day < today; day = addDays(day, 1)) if (!done.has(day)) open.push(day);
  }
  const current = run?.state === "active" ? run : null;
  if (!current) open = [];

  const todayDone = done.has(today);
  const todayOver = todayDone || refused.has(today);
  let next: Standing["next"] = null;
  if (!complete) {
    const day = open[0] ?? (todayOver ? null : today);
    if (day) next = { day, number: current ? daysBetween(current.first, day) + 1 : 1 };
  }
  if (next && next.number > JOURNEY) next = null;
  return { today, attempts, current, open, todayDone, next, total: lit.length, complete };
}

/** The number of a day inside the attempt that holds it. */
export function numberOf(day: Day, attempts: readonly Attempt[]): { attempt: Attempt; number: number } | null {
  for (const attempt of attempts) if (attempt.days.includes(day)) return { attempt, number: daysBetween(attempt.first, day) + 1 };
  return null;
}

/**
 * Whether a try began on the first day it could after the one before it ended.
 * The day after two empty days is the third after the last flame.
 */
export function cameBackAtOnce(attempt: Attempt, attempts: readonly Attempt[]): boolean {
  const before = attempts[attempt.number - 2];
  return !!before && daysBetween(before.days[before.days.length - 1], attempt.first) <= 3;
}
