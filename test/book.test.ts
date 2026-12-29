import { expect, test } from "vitest";
import { initialOf, renderTestBook } from "../app/book/render.ts";

test("the painted initial is a letter, even when a Spanish text opens with a mark", () => {
  expect(initialOf("¿Voy hoy?")).toEqual({ before: "¿", letter: "V", rest: "oy hoy?" });
  expect(initialOf("  él llegó")).toEqual({ before: "", letter: "É", rest: "l llegó" });
});

test("a journal without words gets no initial", () => {
  expect(initialOf("")).toBeNull();
  expect(initialOf("…")).toBeNull();
});

test("days are numbered in plain digits", () => {
  expect(renderTestBook("es", "letter")).toContain("<h3>Día 34</h3>");
  expect(renderTestBook("en", "a4")).toContain("<h2>Stage 10</h2>");
});
