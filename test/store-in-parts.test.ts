import { expect, test } from "vitest";
import { PART, storeInParts } from "../workers/lab/store-in-parts.ts";

function fakeBucket(failOn = 0) {
  const parts: Uint8Array[] = [];
  const log = { completed: false, aborted: false };
  const bucket = {
    createMultipartUpload: async () => ({
      uploadPart: async (partNumber: number, data: Uint8Array) => {
        if (partNumber === failOn) throw new Error("storage said no");
        parts.push(data.slice()); // the caller reuses its buffer
        return { partNumber, etag: String(partNumber) };
      },
      complete: async () => { log.completed = true; },
      abort: async () => { log.aborted = true; },
    }),
  };
  return { bucket: bucket as any, parts, log };
}

function source(total: number, chunk: number) {
  let sent = 0;
  return new ReadableStream<Uint8Array>({
    pull(c) {
      if (sent >= total) return c.close();
      const size = Math.min(chunk, total - sent);
      c.enqueue(Uint8Array.from({ length: size }, (_, i) => (sent + i) % 251));
      sent += size;
    },
  });
}

test("every part but the last is full, and the bytes come back in order", async () => {
  const total = PART * 2 + 12345;
  const { bucket, parts, log } = fakeBucket();
  const stored = await storeInParts(bucket, "k", source(total, 1_000_003), "application/pdf");
  expect(parts.map((p) => p.length)).toEqual([PART, PART, 12345]);
  expect(stored).toMatchObject({ bytes: total, parts: 3 });
  expect(log.completed).toBe(true);
  let at = 0;
  const wrong = parts.some((p) => p.some((b) => b !== at++ % 251));
  expect(wrong).toBe(false);
});

test("a failed part cleans up and reports the failure", async () => {
  const { bucket, log } = fakeBucket(2);
  await expect(storeInParts(bucket, "k", source(PART * 3, 1 << 20), "application/pdf")).rejects.toThrow("storage said no");
  expect(log).toEqual({ completed: false, aborted: true });
});
