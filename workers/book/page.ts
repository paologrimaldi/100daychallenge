import type { Contents } from "../../app/book/contents.ts";
import { renderBook, type Printing } from "../../app/book/render.ts";
import { randomId } from "../data.ts";

/** The book as an answer. Only its own script may run, and nothing may load from elsewhere. */
export function bookPage(contents: Contents, printing: Omit<Printing, "nonce">): Response {
  const nonce = randomId();
  return new Response(renderBook(contents, { ...printing, nonce }), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": `default-src 'none'; img-src 'self'; font-src 'self'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'`,
    },
  });
}
