import { crc32 } from "node:zlib";

export type ZipEntry = { name: string; bytes: Uint8Array };

const bytesOf = (text: string) => new TextEncoder().encode(text);
const u16 = (n: number) => [n & 255, (n >> 8) & 255];
const u32 = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
/** Names are UTF-8, nothing is compressed (photos already are), and every file is dated 1 January 2027. */
const SHARED = [...u16(0x0800), ...u16(0), ...u16(0), ...u16(((2027 - 1980) << 9) | (1 << 5) | 1)];

/** A ZIP written piece by piece, holding one file in memory at a time. */
export async function* zip(entries: AsyncIterable<ZipEntry>): AsyncGenerator<Uint8Array> {
  const index: Uint8Array[] = [];
  let at = 0, count = 0;
  for await (const { name, bytes } of entries) {
    const path = bytesOf(name);
    const about = [...SHARED, ...u32(crc32(bytes)), ...u32(bytes.length), ...u32(bytes.length), ...u16(path.length), ...u16(0)];
    const head = new Uint8Array([...u32(0x04034b50), ...u16(20), ...about, ...path]);
    index.push(new Uint8Array([...u32(0x02014b50), ...u16(20), ...u16(20), ...about, ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(at), ...path]));
    at += head.length + bytes.length;
    count++;
    yield head;
    yield bytes;
  }
  let size = 0;
  for (const line of index) { size += line.length; yield line; }
  yield new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(count), ...u16(count), ...u32(size), ...u32(at), ...u16(0)]);
}

export function streamOf(pieces: AsyncGenerator<Uint8Array>): ReadableStream<Uint8Array> {
  return new ReadableStream({
    async pull(controller) {
      const { done, value } = await pieces.next();
      if (done) controller.close();
      else controller.enqueue(value);
    },
    async cancel() { await pieces.return(undefined); },
  });
}
