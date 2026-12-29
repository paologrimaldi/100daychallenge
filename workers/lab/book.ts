import puppeteer from "@cloudflare/puppeteer";
import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";
import { storeInParts, type StoredFile } from "./store-in-parts.ts";

export type BookOrder = { origin: string; paper: "letter" | "a4"; lang: "en" | "es" };
export type BookResult = StoredFile & { key: string; openMs: number; totalMs: number };

export const bookKey = (id: string) => `lab/books/${id}.pdf`;

/** Opens the printed version of the book in a browser and streams its PDF to storage. */
export class TestBook extends WorkflowEntrypoint<Env, BookOrder> {
  async run(event: WorkflowEvent<BookOrder>, step: WorkflowStep): Promise<BookResult> {
    const { origin, paper, lang } = event.payload;
    const key = bookKey(event.instanceId);
    return step.do(
      "print",
      { retries: { limit: 1, delay: "5 seconds" }, timeout: "15 minutes" },
      async () => {
        const started = Date.now();
        const browser = await puppeteer.launch(this.env.BROWSER, { keep_alive: 600_000 });
        try {
          const page = await browser.newPage();
          page.setDefaultTimeout(0);
          await page.setExtraHTTPHeaders({ "x-lab-key": this.env.LAB_KEY });
          const opened = await page.goto(`${origin}/api/lab/book/print?paper=${paper}&lang=${lang}`, {
            waitUntil: "load",
            timeout: 300_000,
          });
          if (!opened?.ok()) throw new Error(`The book page answered ${opened?.status()}`);
          const broken = await page.evaluate(async () => {
            await document.fonts.ready;
            return [...document.images].filter((i) => !i.naturalWidth).length;
          });
          if (broken) throw new Error(`${broken} pictures did not load`);
          const openMs = Date.now() - started;
          const pdf = await page.createPDFStream({
            printBackground: true,
            preferCSSPageSize: true,
            timeout: 0,
          });
          const stored = await storeInParts(this.env.MEDIA, key, pdf, "application/pdf");
          return { ...stored, key, openMs, totalMs: Date.now() - started };
        } finally {
          await browser.close();
        }
      },
    );
  }
}
