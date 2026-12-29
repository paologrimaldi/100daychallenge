import { expect, test } from "@playwright/test";
import { fits, join, one, setDays, today, words } from "./help.ts";

const t = words.en;
test.use({ locale: "en-US" });

test("an invited friend joins, both see each other, and an account can be deleted", async ({ page, browser }) => {
  await page.goto("/start");
  const ana = await join(page, "Ana", "en", null);
  setDays(ana, [-5, 0]);

  const other = await browser.newContext({ locale: "en-US", timezoneId: "Europe/Madrid", viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  const visit = await other.newPage();
  await visit.goto(`/r/${ana.slug}`);
  await expect(visit.locator("h1")).toHaveText(t.friend.title("Ana"));
  await fits(visit);
  await visit.goto(`/start?from=${ana.slug}`);
  await expect(visit.getByText(t.start.invitedBy("Ana"))).toBeVisible();
  const luis = await join(visit, "Luis", "en", null);
  await visit.goto("/friends");
  await expect(visit.locator(".people").getByText("Ana")).toBeVisible();
  await page.goto("/friends");
  await expect(page.locator(".people").getByText("Luis")).toBeVisible();

  const send = (path: string, body: object) => visit.evaluate(async ([path, body]) => (await fetch(path as string, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).status, [path, body] as const);
  expect(await send("/api/cheer", { slug: ana.slug, day: today(), words: "Keep going!", name: "Somebody else" })).toBe(200);
  expect(one("SELECT name FROM cheer WHERE journey_id = ?", ana.journey)?.name).toBe("Luis");
  await page.goto("/");
  await expect(page.locator(".cheers").getByText("Luis")).toBeVisible();

  await visit.goto("/settings");
  await visit.getByRole("button", { name: t.settings.leave }).click();
  await visit.getByRole("button", { name: t.settings.leaveYes }).click();
  await visit.waitForURL((url) => url.pathname === "/");
  await expect.poll(() => one("SELECT id FROM person WHERE id = ?", luis.id)).toBeUndefined();
  await other.close();
});

test("other sites and signed-out visitors are refused", async ({ request, baseURL }) => {
  expect((await request.post("/api/leave", { headers: { origin: "https://example.com" }, data: {} })).status()).toBe(403);
  expect((await request.post("/api/log", { headers: { origin: baseURL! }, multipart: { line: "x" } })).status()).toBe(401);
  expect((await request.post("/api/auth/sign-up/email", { headers: { origin: baseURL! }, data: {} })).status()).toBe(404);
  expect((await request.get("/lab")).status()).toBe(404);
});
