import type { BookCheer, BookDay, Chapter, Contents, EarlierTry, Mood } from "../../app/book/contents.ts";
import { dayAt, daysBetween, type Attempt, type Day } from "../../app/days/rules.ts";
import type { Journey, Road } from "../data.ts";

type Oath = Journey & { reason: string; moment: string; minimum: string; letter: string };
type JournalRow = { first: Day; stage: number; words: string; mood: Mood | null; voice: string | null };
type WitnessRow = { name: string; words: string; signed_at: number | null };

const span = (a: Attempt) => daysBetween(a.first, a.days[a.days.length - 1]) + 1;
/** Longer lists of earlier tries would bury the road that this book is about. */
const TRIES = 8;

/** The attempt a book tells: the finished one, or the one under way. */
export function attemptOf(road: Road): Attempt | null {
  const { attempts, complete, current } = road.standing;
  return complete ? attempts[attempts.length - 1] : current;
}

export async function contentsOf(db: D1Database, road: Road): Promise<Contents> {
  const { journey, person, standing } = road;
  const attempt = attemptOf(road);
  const [cheerRows, journalRows, witnessRows] = await db.batch([
    db.prepare("SELECT date, name, words, voice FROM cheer WHERE journey_id = ? ORDER BY made_at LIMIT 3000").bind(journey.id),
    db.prepare("SELECT first, stage, words, mood, voice FROM journal WHERE journey_id = ? ORDER BY first, stage").bind(journey.id),
    db.prepare("SELECT name, words, signed_at FROM witness WHERE journey_id = ? ORDER BY made_at").bind(journey.id),
  ]);
  const oath = journey as Oath;
  const byDate = new Map(road.days.map((d) => [d.date, d]));
  const cheers = new Map<Day, BookCheer[]>();
  for (const { date, name, words, voice } of cheerRows.results as (BookCheer & { date: Day })[])
    cheers.set(date, [...(cheers.get(date) ?? []), { name, words, voice }]);
  const journals = journalRows.results as JournalRow[];

  const days: BookDay[] = (attempt?.days ?? []).map((date) => {
    const d = byDate.get(date)!;
    return { number: daysBetween(attempt!.first, date) + 1, date, line: d.line, photo: d.photo, late: !!d.late, cheers: cheers.get(date) ?? [] };
  });
  const chapters: Record<number, Chapter> = {};
  for (const j of journals) if (j.first === attempt?.first) chapters[j.stage] = { words: j.words, mood: j.mood, voice: j.voice };

  const before = standing.attempts.filter((a) => a !== attempt);
  const told = [...before].sort((a, b) => b.days.length - a.days.length).slice(0, TRIES).sort((a, b) => a.number - b.number);
  const earlier = told.map((a): EarlierTry => {
    const rows = a.days.map((date) => byDate.get(date)!);
    const photos = rows.flatMap((d) => d.photo ?? []);
    const every = Math.max(1, photos.length / 5);
    const journal = journals.filter((j) => j.first === a.first && j.words).pop();
    return {
      number: a.number, first: a.first, last: a.days[a.days.length - 1], days: a.days.length,
      photos: photos.filter((_, i) => Math.floor(i / every) !== Math.floor((i - 1) / every)).slice(0, 5),
      words: journal?.words ?? rows.filter((d) => d.line).pop()?.line ?? "",
    };
  });

  const open = standing.attempts.some((a) => span(a) >= 50);
  return {
    name: person.name, habit: oath.habit, reason: oath.reason, moment: oath.moment, minimum: oath.minimum,
    letter: open && oath.letter ? oath.letter : null, letterWaits: !open && !!oath.letter,
    first: attempt?.first ?? null, complete: standing.complete, days, chapters,
    earlier, earlierTries: before.length, earlierDays: before.reduce((sum, a) => sum + a.days.length, 0),
    witnesses: (witnessRows.results as WitnessRow[]).map((w) => ({ name: w.name, words: w.words, signed: w.signed_at ? dayAt(w.signed_at, person.zone) : null })),
  };
}

/** Raise this when the pages themselves change enough to be worth printing again. */
const EDITION = 1;

/** Two books with the same mark would look the same. */
export async function markOf(contents: Contents, paper: string, lang: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([EDITION, paper, lang, contents])));
  return [...new Uint8Array(hash)].slice(0, 16).map((b) => b.toString(16).padStart(2, "0")).join("");
}
