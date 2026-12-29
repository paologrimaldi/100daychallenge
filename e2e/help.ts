import { readdirSync } from "node:fs";
import { join as path } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, type Page } from "@playwright/test";
import { addDays, dayAt } from "../app/days/rules.ts";
import { en } from "../app/i18n/en.ts";
import { es } from "../app/i18n/es.ts";

export const words = { en, es };
export type Lang = keyof typeof words;
export const ZONE = "America/Guatemala";
export const today = () => dayAt(Date.now(), ZONE);

/** The database of the app on this machine, so a test can put someone on day 40 without waiting 40 days. */
export const db = (() => {
  const folder = ".cloudflare/state/v3/d1/miniflare-D1DatabaseObject";
  const file = readdirSync(folder).find((f) => f.endsWith(".sqlite") && f !== "metadata.sqlite")!;
  const open = new DatabaseSync(path(folder, file));
  open.exec("PRAGMA busy_timeout = 5000");
  return open;
})();

export const one = <T = Record<string, any>>(sql: string, ...values: (string | number)[]) => db.prepare(sql).get(...values) as T | undefined;

/** The newest code sent to an address. */
async function codeFor(email: string): Promise<string> {
  const read = () => one<{ value: string }>("SELECT value FROM verification WHERE identifier LIKE ? ORDER BY rowid DESC", `%${email}`)?.value.match(/^\d{6}/)?.[0];
  await expect.poll(read).toBeTruthy();
  return read()!;
}

export type Someone = { name: string; id: string; journey: string; slug: string };

/** Fills in the first pages from wherever the visitor is now, up to the emailed code. */
export async function join(page: Page, name: string, lang: Lang, line: string | null): Promise<Someone> {
  const t = words[lang];
  const email = `${crypto.randomUUID()}@example.com`;
  db.exec("DELETE FROM tally WHERE key LIKE 'code-from:%';"); // one machine joins more often than one person would
  // The page is readable before it reacts to taps.
  await expect(async () => {
    await page.getByRole("button", { name: t.start.ideas[0], exact: true }).click();
    await expect(page.locator("input[type=text]")).toHaveValue(t.start.ideas[0], { timeout: 500 });
  }).toPass();
  await page.getByRole("button", { name: t.start.next, exact: true }).click();
  if (line) {
    await page.locator("textarea").fill(line);
    await page.getByRole("button", { name: t.start.next, exact: true }).click();
  } else await page.getByRole("button", { name: t.start.later }).click();
  await page.locator("input[type=text]").fill(name);
  await page.locator("input[type=email]").fill(email);
  await page.getByRole("button", { name: t.start.send }).click();
  await page.locator("input.code").waitFor();
  await page.locator("input.code").fill(await codeFor(email));
  await page.waitForURL((url) => url.pathname === "/");
  const row = one('SELECT person.id, journey.id AS journey, slug FROM person JOIN "user" ON "user".id = person.id JOIN journey ON person_id = person.id WHERE email = ?', email)!;
  return { name, id: row.id, journey: row.journey, slug: row.slug };
}

/** Makes these days, counted from today, the only ones this person has logged. */
export function setDays(someone: Someone, ...ranges: [number, number][]): void {
  db.prepare("DELETE FROM day WHERE journey_id = ?").run(someone.journey);
  db.prepare("DELETE FROM missed WHERE journey_id = ?").run(someone.journey);
  const add = db.prepare("INSERT INTO day (journey_id, date, line, photo, late, made_at, arrived_at) VALUES (?, ?, 'A line about the day.', NULL, 0, ?, ?)");
  for (const [from, to] of ranges) for (let i = from; i <= to; i++) add.run(someone.journey, addDays(today(), i), Date.now(), Date.now());
}

/** Nothing on the page is wider than the phone. */
export async function fits(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), page.url()).toBeLessThanOrEqual(0);
}
