import { describe, expect, it } from "vitest";
import { addDays, cameBackAtOnce, dayAt, isDay, isZone, mayLog, momentOf, numberOf, standing } from "../app/days/rules.ts";

const GT = "America/Guatemala"; // UTC-6 all year
const MADRID = "Europe/Madrid";
/** A wall-clock time in Guatemala. */
const gt = (text: string) => Date.parse(`${text.replace(" ", "T")}:00-06:00`);
const run = (from: string, count: number) => Array.from({ length: count }, (_, i) => addDays(from, i));

// 2027-01-04 is a Monday.
const before = run("2026-12-30", 5); // Wednesday to Sunday
const [MON, TUE, WED] = ["2027-01-04", "2027-01-05", "2027-01-06"];

describe("which day it is", () => {
  it("turns at 3 a.m.", () => {
    expect(dayAt(gt("2027-01-05 01:30"), GT)).toBe(MON);
    expect(dayAt(gt("2027-01-05 02:59"), GT)).toBe(MON);
    expect(dayAt(gt("2027-01-05 03:00"), GT)).toBe(TUE);
  });

  it("neither loses nor doubles a day when the clocks change", () => {
    for (const [zone, start] of [[MADRID, "2027-03-26"], [MADRID, "2027-10-29"], ["America/New_York", "2027-03-12"], ["America/New_York", "2027-11-05"]]) {
      const seen: string[] = [];
      for (let t = Date.parse(`${start}T12:00:00Z`), i = 0; i < 5 * 96; i++, t += 900_000) {
        const day = dayAt(t, zone);
        if (seen.at(-1) !== day) seen.push(day);
      }
      expect(seen).toEqual(run(seen[0], seen.length));
      expect(seen.length).toBeGreaterThanOrEqual(5);
    }
  });

  it("refuses dates and zones that do not exist", () => {
    expect(isDay("2027-02-29")).toBe(false);
    expect(isDay("2028-02-29")).toBe(true);
    expect(isDay("yesterday")).toBe(false);
    expect(isZone(GT)).toBe(true);
    expect(isZone("Mars/Olympus")).toBe(false);
  });
});

describe("logging late", () => {
  it("Monday added on Tuesday at 11 p.m. continues the streak, marked late", () => {
    const now = gt("2027-01-05 23:00");
    expect(mayLog(MON, now, [GT])).toEqual({ ok: true, late: true });
    expect(standing([...before, MON], [], now, [GT])).toMatchObject({ current: { number: 1 }, open: [], next: { day: TUE, number: 7 } });
  });

  it("Monday can still be added on Wednesday at 2:59 a.m., and not at 3:00", () => {
    expect(mayLog(MON, gt("2027-01-06 02:59"), [GT])).toEqual({ ok: true, late: true });
    expect(mayLog(MON, gt("2027-01-06 03:00"), [GT])).toEqual({ ok: false, why: "too-late" });
  });

  it("offers the empty day first, then today", () => {
    const s = standing(before, [], gt("2027-01-05 10:00"), [GT]);
    expect(s).toMatchObject({ open: [MON], todayDone: false, next: { day: MON, number: 6 } });
  });

  it("keeps the attempt alive while Monday is open and Tuesday is lit", () => {
    const s = standing([...before, TUE], [], gt("2027-01-05 22:00"), [GT]);
    expect(s).toMatchObject({ open: [MON], todayDone: true, next: { day: MON, number: 6 } });
    expect(numberOf(TUE, s.attempts)?.number).toBe(7);
  });

  it("allows every day of the journey to be a day late", () => {
    const start = "2027-01-04";
    const lit: string[] = [];
    for (let i = 0; i < 100; i++) {
      const day = addDays(start, i);
      const now = gt(`${addDays(day, 1)} 21:00`);
      expect(mayLog(day, now, [GT]).ok).toBe(true);
      if (i) expect(standing(lit, [], now, [GT]).next).toEqual({ day, number: i + 1 });
      lit.push(day);
    }
    expect(standing(lit, [], gt("2027-04-14 21:00"), [GT]).complete).toBe(true);
  });

  it("does not take a day that has not come", () => {
    expect(mayLog(TUE, gt("2027-01-04 20:00"), [GT])).toEqual({ ok: false, why: "too-early" });
  });
});

describe("going back to the start", () => {
  it("resets when Monday is still empty on Wednesday at 3 a.m.", () => {
    expect(standing(before, [], gt("2027-01-06 02:59"), [GT]).current).not.toBeNull();
    const s = standing(before, [], gt("2027-01-06 03:00"), [GT]);
    expect(s).toMatchObject({ current: null, total: 5, next: { day: WED, number: 1 }, attempts: [{ state: "reset" }] });
  });

  it("turns Tuesday into day 1 when only Monday was missed", () => {
    const s = standing([...before, TUE], [], gt("2027-01-06 03:00"), [GT]);
    expect(s).toMatchObject({ current: { number: 2, first: TUE }, total: 6, next: { day: WED, number: 2 } });
  });

  it("ends the attempt at once when the person says they did not do it", () => {
    const now = gt("2027-01-05 09:00");
    expect(standing(before, [MON], now, [GT])).toMatchObject({ current: null, next: { day: TUE, number: 1 } });
    expect(standing([...before, TUE], [MON], now, [GT])).toMatchObject({ current: { first: TUE, number: 2 } });
    expect(standing([...before, MON], [TUE], now, [GT])).toMatchObject({ current: null, next: null });
    expect(standing([...before, MON], [TUE], gt("2027-01-06 09:00"), [GT])).toMatchObject({ next: { day: WED, number: 1 } });
  });

  it("starts a new person at day 1", () => {
    expect(standing([], [], gt("2027-01-04 09:00"), [GT])).toMatchObject({ current: null, next: { day: MON, number: 1 }, total: 0, attempts: [] });
  });
});

describe("travel and lost connections", () => {
  it("uses the later deadline after a flight from Guatemala to Madrid", () => {
    // Wednesday 3:30 a.m. in Madrid is still Tuesday evening in Guatemala.
    const now = Date.parse("2027-01-06T03:30:00+01:00");
    expect(standing(before, [], now, [MADRID]).current).toBeNull();
    expect(standing(before, [], now, [MADRID, GT])).toMatchObject({ open: [MON, TUE], next: { day: MON, number: 6 } });
    expect(mayLog(MON, now, [MADRID, GT])).toEqual({ ok: true, late: true });
    expect(mayLog(WED, now, [MADRID, GT])).toEqual({ ok: true, late: false });
  });

  it("does not reset after flying back west", () => {
    const now = gt("2027-01-05 20:00"); // already Wednesday in Madrid
    const s = standing([...before, MON, TUE, WED], [], now, [GT, MADRID]);
    expect(s).toMatchObject({ current: { number: 1 }, todayDone: true, next: null });
  });

  it("counts a weekend logged offline and sent on Monday", () => {
    const [sat, sun] = ["2027-01-09", "2027-01-10"];
    const arrived = gt("2027-01-11 20:00");
    for (const day of [sat, sun]) expect(mayLog(day, momentOf(gt(`${day} 18:00`), arrived), [GT])).toEqual({ ok: true, late: false });
    expect(standing(run("2027-01-05", 6), [], arrived, [GT])).toMatchObject({ current: { number: 1 }, next: { number: 7 } });
  });

  it("restores an attempt that was reset before the offline log arrived", () => {
    const now = gt("2027-01-06 12:00");
    expect(standing(before, [], now, [GT]).current).toBeNull();
    expect(standing([...before, MON], [], now, [GT])).toMatchObject({ current: { number: 1 }, open: [TUE] });
  });

  it("stops trusting the phone's time after 72 hours, or when it claims the future", () => {
    const arrived = gt("2027-01-08 12:00");
    expect(momentOf(arrived - 72 * 3_600_000, arrived)).toBe(arrived - 72 * 3_600_000);
    expect(momentOf(arrived - 72 * 3_600_000 - 1, arrived)).toBe(arrived);
    expect(momentOf(arrived + 60_000, arrived)).toBe(arrived);
  });
});

describe("arriving", () => {
  it("needs 100 dates in a row", () => {
    const now = gt("2027-04-13 20:00");
    expect(standing(run("2027-01-04", 99), [], now, [GT])).toMatchObject({ complete: false, next: { number: 100 } });
    expect(standing(run("2027-01-04", 100), [], now, [GT])).toMatchObject({ complete: true, next: null, attempts: [{ state: "complete" }] });
  });

  it("waits for an empty day before day 100", () => {
    const days = run("2027-01-04", 100).filter((d) => d !== "2027-04-12");
    expect(standing(days, [], gt("2027-04-13 20:00"), [GT])).toMatchObject({ complete: false, next: { day: "2027-04-12", number: 99 } });
  });

  it("counts a date once, however often it is sent", () => {
    expect(standing([MON, MON, MON], [], gt("2027-01-04 20:00"), [GT])).toMatchObject({ total: 1, current: { days: [MON] } });
  });
});

describe("starting again at once", () => {
  const marks = (logged: string[], missed: string[] = []) => {
    const { attempts } = standing(logged, missed, Date.parse("2027-01-20T18:00:00Z"), ["America/Guatemala"]);
    return attempts.map((a) => cameBackAtOnce(a, attempts));
  };
  it("earns its mark on the first day after two empty ones, and not a day later", () => {
    expect(marks(["2027-01-01", "2027-01-04"])).toEqual([false, true]);
    expect(marks(["2027-01-01", "2027-01-05"])).toEqual([false, false]);
  });
  it("also counts after someone says they did not do a day", () => {
    expect(marks(["2027-01-01", "2027-01-03"], ["2027-01-02"])).toEqual([false, true]);
  });
});
