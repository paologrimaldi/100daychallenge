import type { Day } from "../days/rules.ts";

/** Everything a book is made of. The server gathers it, the renderer turns it into pages. */
export type Mood = "hard" | "steady" | "strong";
export type BookCheer = { name: string; words: string; voice: string | null };
export type BookDay = { number: number; date: Day; line: string; photo: string | null; late: boolean; cheers: BookCheer[] };
export type Chapter = { words: string; mood: Mood | null; voice: string | null };
export type EarlierTry = { number: number; first: Day; last: Day; days: number; photos: string[]; words: string };
export type BookWitness = { name: string; words: string; signed: Day | null };
export type Contents = {
  name: string; habit: string; reason: string; moment: string; minimum: string;
  /** Null until day 50 has been reached once, so the preview cannot give it away. */
  letter: string | null; letterWaits: boolean;
  /** First day of the attempt this book tells, or null before its first flame. */
  first: Day | null;
  complete: boolean;
  days: BookDay[];
  chapters: Record<number, Chapter>;
  earlier: EarlierTry[]; earlierTries: number; earlierDays: number;
  witnesses: BookWitness[];
};

export type Paper = "letter" | "a4";
export const PAPER: Record<Paper, { w: number; h: number; css: string }> = {
  letter: { w: 8.5, h: 11, css: "8.5in 11in" },
  a4: { w: 8.268, h: 11.693, css: "210mm 297mm" },
};
export const pickPaper = (value: unknown): Paper => (value === "a4" ? "a4" : "letter");
/** US Letter in the Americas and A4 elsewhere. */
export const paperFor = (zone: string): Paper => (/^(America|US|Canada)\/|^Pacific\/Honolulu$/.test(zone) ? "letter" : "a4");
