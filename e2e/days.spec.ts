import { expect, test } from "@playwright/test";
import { addDays } from "../app/days/rules.ts";
import { fits, join, one, setDays, today, words, type Lang } from "./help.ts";

for (const lang of ["en", "es"] as Lang[]) {
  test.describe(lang, () => {
    test.use({ locale: lang === "en" ? "en-US" : "es-GT" });
    const t = words[lang];

    test("a visitor joins and lights day 1", async ({ page }) => {
      await page.goto("/");
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      await expect(page.locator("h1")).toBeVisible();
      await fits(page);
      await page.locator('a[href="/start"]').click();
      const me = await join(page, "Ana", lang, "First run by the sea.");
      await expect(page.locator("h1")).toHaveText(t.days.toGate(9));
      await expect(page.getByRole("link", { name: t.days.share(1) })).toBeVisible();
      expect(one("SELECT line FROM day WHERE journey_id = ?", me.journey)?.line).toBe("First run by the sea.");
      for (const path of ["/", "/log", "/oath", "/book", "/friends", "/settings", "/privacy", "/terms", `/r/${me.slug}`, `/r/${me.slug}/${today()}`]) {
        expect((await page.goto(path))?.status(), path).toBe(200);
        await fits(page);
      }
    });

    test("a day can be saved one day late, and two empty days start again", async ({ page }) => {
      await page.goto("/start");
      const me = await join(page, "Luis", lang, null);
      await expect(page.getByRole("link", { name: t.days.light(1) })).toBeVisible();

      setDays(me, [-24, -2]);
      await page.goto("/");
      await page.getByRole("link", { name: t.days.lateButton(24) }).click();
      await page.locator("textarea").fill("Late, but done.");
      await page.getByRole("button", { name: t.log.saveLate }).click();
      await page.waitForURL(/lit=/);
      await expect.poll(() => one("SELECT late FROM day WHERE journey_id = ? AND date = ?", me.journey, addDays(today(), -1))?.late).toBe(1);
      await page.goto("/");
      await expect(page.getByRole("link", { name: t.days.light(25) })).toBeVisible();

      setDays(me, [-24, -3]);
      await page.goto("/");
      await expect(page.locator("h1")).toHaveText(t.days.resetTitle);
      await page.getByRole("link", { name: t.days.light(1) }).click();
      await page.locator("textarea").fill("Again.");
      await page.getByRole("button", { name: t.log.save }).click();
      await page.waitForURL(/lit=/);
      await expect(page.getByText(t.days.cameBackText)).toBeVisible();
      await expect(page.getByText(t.days.cameBack, { exact: true })).toBeVisible();
    });

    test("a gate opens on day 10 and the road ends on day 100", async ({ page }) => {
      await page.goto("/start");
      const me = await join(page, "Eva", lang, null);
      setDays(me, [-9, 0]);
      await page.goto("/");
      await expect(page.locator("h1")).toHaveText(t.days.atGate(1));
      await page.getByRole("link", { name: t.gate.tell, exact: true }).click();
      await page.locator("textarea").first().waitFor();
      await fits(page);

      setDays(me, [-99, 0]);
      await page.goto("/");
      await expect(page.locator("h1")).toHaveText(t.days.arrived);
      await fits(page);
    });
  });
}

test("a day saved without a connection is sent later", async ({ page, context }) => {
  const t = words.en;
  await page.goto("/start");
  const me = await join(page, "Noa", "en", null);
  setDays(me, [-3, -1]);
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.goto("/log");
  await expect.poll(() => page.evaluate(async () => (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((r) => new URL(r.url).pathname)))).flat())).toContain("/log");
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await context.setOffline(true);
  await page.goto("/log");
  await page.locator("textarea").fill("No signal here.");
  await page.getByRole("button", { name: t.log.save }).click();
  await page.waitForURL(/lit=/);
  await expect(page.getByText(t.days.waiting)).toBeVisible();
  await context.setOffline(false);
  await expect.poll(() => one("SELECT line FROM day WHERE journey_id = ? AND date = ?", me.journey, today())?.line).toBe("No signal here.");
});
