import { useEffect, useState } from "react";
import type { Road } from "../../workers/data.ts";
import { waitingDays, type Entry } from "./outbox.ts";
import { standing, type Day, type Standing } from "./rules.ts";

export type SeenDay = { date: Day; line: string; photo: string | null; late: boolean };
export type SeenRoad = { slug: string; habit: string; name: string; zones: string[]; days: SeenDay[]; missed: Day[]; now: number };

/** What a page may know about a road. Email addresses and ids stay on the server. */
export function show(road: Road, zones: string[], now: number): SeenRoad {
  return {
    slug: road.journey.slug, habit: road.journey.habit, name: road.person.name, zones, now, missed: road.missed,
    days: road.days.map(({ date, line, photo, late }) => ({ date, line, photo, late: !!late })),
  };
}

export const standingOf = (road: SeenRoad, now = road.now, more: Day[] = []): Standing =>
  standing([...road.days.map((d) => d.date), ...more], road.missed, now, road.zones);

/** Your own road, counting days that are still waiting on the phone, and moving on when the day turns. */
export function useOwnRoad(road: SeenRoad) {
  const [waiting, setWaiting] = useState<Entry[]>([]);
  const [now, setNow] = useState(road.now);
  useEffect(() => {
    const look = () => { setNow(Date.now()); waitingDays().then(setWaiting); };
    look();
    const seen = () => { if (!document.hidden) look(); };
    document.addEventListener("visibilitychange", seen);
    const timer = setInterval(look, 60_000);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", seen); };
  }, [road]);
  return { waiting, standing: standingOf(road, now, waiting.map((w) => w.day)) };
}

/** How many flames burn on the road: up to the furthest day of the current run. */
export function flames(s: Standing): number {
  const run = s.current ?? (s.complete ? s.attempts[s.attempts.length - 1] : null);
  if (!run) return 0;
  const last = run.days[run.days.length - 1];
  return Math.min(100, Math.round((Date.parse(last) - Date.parse(run.first)) / 86_400_000) + 1);
}

/** Days walked in each try before this one. Their ruins stay beside the road. */
export const pastOf = (s: Standing): number[] =>
  s.attempts.filter((a) => a !== s.current && !(s.complete && a === s.attempts[s.attempts.length - 1])).map((a) => a.days.length);
