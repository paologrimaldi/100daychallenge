import { expect, test } from "@playwright/test";
import { fits, join, setDays, words, type Lang } from "./help.ts";

const phones = {
  iPhone: ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1", "safari"],
  Android: ["Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36", "android"],
  Samsung: ["Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36", "samsung"],
} as const;

for (const [name, [userAgent, steps]] of Object.entries(phones)) {
  const lang: Lang = name === "iPhone" ? "es" : "en";
  test.describe(name, () => {
    test.use({ userAgent, hasTouch: true, locale: lang === "en" ? "en-US" : "es-GT" });
    test("install steps fit the phone, and the other phone is one tap away", async ({ page }) => {
      const t = words[lang].install;
      // Chromium offers its own install window here, which would hide the steps under test.
      await page.addInitScript(() => addEventListener("beforeinstallprompt", (e) => e.stopImmediatePropagation(), true));
      await page.goto("/start");
      const me = await join(page, "Ana", lang, null);
      setDays(me, [-3, 0]);
      await page.goto("/");
      const guide = page.locator(".install");
      await expect(guide.getByText(t[steps][0])).toBeVisible();
      await guide.locator("label", { hasText: name === "iPhone" ? "Android" : "iPhone" }).click();
      await expect(guide.getByText(t[name === "iPhone" ? "android" : "safari"][0])).toBeVisible();
      await fits(page);
      await page.goto("/book");
      await expect(page.locator('a[href="https://buymeacoffee.com/paologrimaldi"]')).toBeVisible();
      await fits(page);
    });
  });
}
