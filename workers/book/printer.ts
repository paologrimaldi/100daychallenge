import puppeteer from "@cloudflare/puppeteer";
import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";
import { bookWords } from "../../app/i18n/book.ts";
import type { Person } from "../data.ts";
import { sendPush } from "../lab/push.ts";
import { storeInParts } from "../lab/store-in-parts.ts";
import { printKey } from "./key.ts";
import { fileOf } from "./order.ts";

export type PrintOrder = { bookId: string; origin: string };

/** Opens a finished book in a browser, streams its PDF to storage and tells its owner. */
export class BookPrinter extends WorkflowEntrypoint<Env, PrintOrder> {
  async run(event: WorkflowEvent<PrintOrder>, step: WorkflowStep): Promise<void> {
    const { bookId, origin } = event.payload;
    const { DB } = this.env;
    await step.do("begin", async () => { await DB.prepare("UPDATE book SET state = 'making' WHERE id = ?").bind(bookId).run(); });
    let made: { pages: number; bytes: number };
    try {
      made = await step.do("print", { retries: { limit: 1, delay: "10 seconds" }, timeout: "15 minutes" }, () => this.print(bookId, origin));
    } catch (error) {
      console.error("book", bookId, error);
      await step.do("give up", async () => { await DB.prepare("UPDATE book SET state = 'failed' WHERE id = ?").bind(bookId).run(); });
      return;
    }
    const kept = await step.do("finish", async () => {
      const { meta } = await DB.prepare("UPDATE book SET state = 'ready', file = ?, pages = ?, bytes = ? WHERE id = ?").bind(fileOf(bookId), made.pages, made.bytes, bookId).run();
      // The account was deleted while its book was being printed.
      if (!meta.changes) await this.env.MEDIA.delete(fileOf(bookId));
      return meta.changes > 0;
    });
    // Never sent twice: a second message would be worse than a missing one.
    if (kept) await step.do("tell", { retries: { limit: 0, delay: 0 } }, () => this.tell(bookId, origin)).catch((error) => console.error("book message", error));
  }

  private async print(bookId: string, origin: string): Promise<{ pages: number; bytes: number }> {
    const browser = await puppeteer.launch(this.env.BROWSER, { keep_alive: 600_000 });
    try {
      const page = await browser.newPage();
      page.setDefaultTimeout(0);
      await page.setExtraHTTPHeaders({ "x-book-key": await printKey(this.env.AUTH_SECRET, bookId) });
      const opened = await page.goto(`${origin}/api/book/print/${bookId}`, { waitUntil: "load", timeout: 300_000 });
      if (!opened?.ok()) throw new Error(`The book page answered ${opened?.status()}`);
      // Set by app/book/flow.ts once long texts have been carried over to new pages.
      await page.waitForFunction(() => document.documentElement.dataset.pages, { timeout: 60_000 });
      const { pages, broken } = await page.evaluate(() => ({
        pages: Number(document.documentElement.dataset.pages),
        broken: [...document.images].filter((i) => !i.naturalWidth).length,
      }));
      if (broken) throw new Error(`${broken} pictures did not load`);
      const pdf = await page.createPDFStream({ printBackground: true, preferCSSPageSize: true, timeout: 0 });
      const { bytes } = await storeInParts(this.env.MEDIA, fileOf(bookId), pdf, "application/pdf");
      return { pages, bytes };
    } finally {
      await browser.close();
    }
  }

  /** A notification where reminders are on, an email everywhere else. */
  private async tell(bookId: string, origin: string): Promise<void> {
    const { DB, EMAIL } = this.env;
    const owner = await DB
      .prepare(`SELECT person.*, "user".email, journey.slug FROM book JOIN journey ON journey.id = book.journey_id JOIN person ON person.id = journey.person_id JOIN "user" ON "user".id = person.id WHERE book.id = ?`)
      .bind(bookId)
      .first<Person & { email: string; slug: string }>();
    if (!owner) return;
    const t = bookWords[owner.lang];
    const link = `${origin}/book?road=${owner.slug}`;
    const { results } = await DB.prepare("SELECT endpoint, p256dh, auth FROM device WHERE person_id = ?").bind(owner.id).all<{ endpoint: string; p256dh: string; auth: string }>();
    const answers = await Promise.all(results.map(({ endpoint, p256dh, auth }) =>
      sendPush({ endpoint, keys: { p256dh, auth } }, { ...t.ready, navigate: link, lang: owner.lang, tag: "book" }, JSON.parse(this.env.VAPID_PRIVATE_JWK), origin)));
    if (answers.some((a) => a.status >= 200 && a.status < 300)) return;
    await EMAIL.send({ to: owner.email, from: { email: "codes@100daychallenge.app", name: "100 Day Challenge" }, subject: t.mail.subject, text: t.mail.body(link) });
  }
}
