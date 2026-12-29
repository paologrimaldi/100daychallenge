export type StoredFile = { bytes: number; parts: number; largestChunk: number };

/** R2 needs every part except the last to be the same size, and at least 5 MiB. */
export const PART = 8 * 1024 * 1024;

type Bucket = Pick<R2Bucket, "createMultipartUpload">;

/** Saves a stream of unknown length while never holding more than one part in memory. */
export async function storeInParts(
  bucket: Bucket,
  key: string,
  source: ReadableStream<Uint8Array>,
  contentType: string,
): Promise<StoredFile> {
  const upload = await bucket.createMultipartUpload(key, { httpMetadata: { contentType } });
  const parts: R2UploadedPart[] = [];
  const buffer = new Uint8Array(PART);
  let filled = 0;
  let bytes = 0;
  let largestChunk = 0;

  const flush = async () => {
    parts.push(await upload.uploadPart(parts.length + 1, buffer.subarray(0, filled)));
    filled = 0;
  };

  const reader = source.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      largestChunk = Math.max(largestChunk, value.byteLength);
      let offset = 0;
      while (offset < value.byteLength) {
        const take = Math.min(PART - filled, value.byteLength - offset);
        buffer.set(value.subarray(offset, offset + take), filled);
        filled += take;
        offset += take;
        if (filled === PART) await flush();
      }
    }
    if (filled || !parts.length) await flush();
    await upload.complete(parts);
  } catch (error) {
    await reader.cancel(error).catch(() => {});
    await upload.abort().catch(() => {});
    throw error;
  }
  return { bytes, parts: parts.length, largestChunk };
}
