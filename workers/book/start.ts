import { exports } from "cloudflare:workers";

/** Hands a waiting book to the printer, which works on after the request has ended. */
export async function startPrinting(bookId: string, origin: string): Promise<void> {
  await exports.BookPrinter.create({ id: bookId.replace(/^[-_]/, "b$&"), params: { bookId, origin } });
}
