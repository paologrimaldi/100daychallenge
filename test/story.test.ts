import { expect, test } from "vitest";
import { wrap } from "../app/story/draw.ts";

const measure = (text: string) => text.length;

test("a long line is cut at two lines with an ellipsis that still fits", () => {
  const lines = wrap(measure, "one two three four five six seven eight", 10, 2);
  expect(lines).toHaveLength(2);
  expect(lines[1].endsWith("…")).toBe(true);
  expect(lines.every((l) => measure(l) <= 10)).toBe(true);
});

test("a short line is left alone", () => {
  expect(wrap(measure, "done", 10, 2)).toEqual(["done"]);
  expect(wrap(measure, "  ", 10, 2)).toEqual([]);
});
