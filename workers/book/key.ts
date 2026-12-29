const bytes = (text: string) => new TextEncoder().encode(text);

const keyFrom = (secret: string) => crypto.subtle.importKey("raw", bytes(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);

/** Opens the printed pages of one book, for our own printing browser only. */
export async function printKey(secret: string, bookId: string): Promise<string> {
  const signed = await crypto.subtle.sign("HMAC", await keyFrom(secret), bytes(`print-book:${bookId}`));
  return [...new Uint8Array(signed)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function isPrintKey(secret: string, bookId: string, offered: string | null): Promise<boolean> {
  if (!offered || !/^[0-9a-f]{64}$/.test(offered)) return false;
  const signature = Uint8Array.from(offered.match(/../g)!, (pair) => parseInt(pair, 16));
  return crypto.subtle.verify("HMAC", await keyFrom(secret), signature, bytes(`print-book:${bookId}`));
}
