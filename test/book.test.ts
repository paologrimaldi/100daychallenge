import { expect, test } from "vitest";
import { paperFor } from "../app/book/contents.ts";
import { mapPoint } from "../app/book/map.ts";
import { besideAndAfter, initialOf, renderBook, type Printing } from "../app/book/render.ts";
import { sampleBook } from "../app/book/sample.ts";

const print = (more: Partial<Printing> = {}): Printing => ({ lang: "en", paper: "letter", preview: false, origin: "https://x.com", nonce: "n", ...more });

test("the painted initial is a letter, even when a Spanish text opens with a mark", () => {
  expect(initialOf("¿Voy hoy?")).toEqual({ before: "¿", letter: "V", rest: "oy hoy?" });
  expect(initialOf("  él llegó")).toEqual({ before: "", letter: "É", rest: "l llegó" });
  expect(initialOf("")).toBeNull();
  expect(initialOf("…")).toBeNull();
});

test("days are numbered in plain digits, and every stage has its page", () => {
  expect(renderBook(sampleBook("es"), print({ lang: "es" }))).toContain("<h3>Día 34</h3>");
  const book = renderBook(sampleBook("en"), print({ paper: "a4" }));
  expect(book).toContain("<h2>Stage 10</h2>");
  expect(book).toContain("size:210mm 297mm");
});

test("nothing people write can become part of the page's code", () => {
  const evil = `<img src=x onerror=alert(1)>"'&`;
  const c = sampleBook("en");
  Object.assign(c, { name: evil, habit: evil, reason: evil, moment: evil, minimum: evil, letter: evil });
  c.days.forEach((d) => { d.line = evil; d.cheers = Array.from({ length: 5 }, () => ({ name: evil, words: evil, voice: null })); });
  for (const chapter of Object.values(c.chapters)) chapter.words = evil;
  c.earlier[0].words = evil;
  c.witnesses = [{ name: evil, words: evil, signed: "2027-04-25" }];
  for (const preview of [true, false]) expect(renderBook(c, print({ preview }))).not.toContain("<img src=x");
});

test("the letter to oneself stays closed in the preview until it may be read", () => {
  const c = { ...sampleBook("en"), complete: false, letter: null, letterWaits: true };
  expect(renderBook(c, print({ preview: true }))).toContain("Your letter opens on day 50.");
  expect(renderBook(c, print())).not.toContain("Your letter opens on day 50.");
});

test("an empty book still has a page for each of the 100 days", () => {
  const c = { ...sampleBook("en"), days: [], chapters: {}, first: null, complete: false };
  const book = renderBook(c, print({ preview: true }));
  expect(book.match(/id="day-\d+"/g)).toHaveLength(100);
  expect(book).toContain('data-start="cover"');
});

test("cheers that do not fit beside the photo are kept for the end of the stage", () => {
  const cheers = Array.from({ length: 6 }, (_, i) => ({ name: "Ana", words: "x".repeat(i === 1 ? 300 : 100), voice: null }));
  const { beside, after } = besideAndAfter(cheers);
  expect(beside).toHaveLength(3);
  expect(after).toHaveLength(3);
  expect(after[0].words).toHaveLength(300);
});

test("the road on the map never jumps", () => {
  for (let day = 0; day < 100; day += 0.5) {
    const [ax, ay] = mapPoint(day), [bx, by] = mapPoint(day + 0.5);
    expect(Math.hypot(bx - ax, by - ay)).toBeLessThan(25);
  }
});

test("paper follows the place", () => {
  expect([paperFor("America/Guatemala"), paperFor("Europe/Madrid"), paperFor("Pacific/Honolulu")]).toEqual(["letter", "a4", "letter"]);
});
