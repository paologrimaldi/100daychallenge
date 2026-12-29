import { expect, test } from "vitest";
import { langOf, words } from "../app/i18n/index.ts";
import { roman } from "../app/book/render.ts";
import { summarise } from "../app/road/start.ts";

const from = (path: string, headers = {}) => langOf(new Request(`https://x.com${path}`, { headers }));

test("language: the address wins, then the saved choice, then the phone", () => {
  expect(from("/", { "accept-language": "es-GT,es;q=0.9,en;q=0.8" })).toBe("es");
  expect(from("/", { "accept-language": "fr,en;q=0.5" })).toBe("en");
  expect(from("/", { "accept-language": "es", cookie: "x=1; lang=en" })).toBe("en");
  expect(from("/?lang=es", { cookie: "lang=en" })).toBe("es");
  expect(from("/")).toBe("en");
});

test("no text is empty in either language", () => {
  const check = (value: unknown): void => {
    if (typeof value === "function") expect((value as any)(3)).toMatch(/\S/);
    else if (typeof value === "object") Object.values(value!).forEach(check);
    else expect(value).toMatch(/\S/);
  };
  check(words);
});

test("day numbers in the book", () => {
  expect([1, 4, 9, 34, 40, 89, 99, 100].map(roman)).toEqual(["i", "iv", "ix", "xxxiv", "xl", "lxxxix", "xcix", "c"]);
});

test("the slowest moments are not hidden by the average", () => {
  const m = summarise([...Array(95).fill(16), ...Array(5).fill(100)]);
  expect(m.slowest).toBe(10);
  expect(m.fps).toBeGreaterThan(45);
});
