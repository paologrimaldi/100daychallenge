import type { Day } from "./rules.ts";

/** The day a camera says it took a JPEG, read from the photo itself, or null. */
export async function takenOn(file: Blob): Promise<Day | null> {
  const v = new DataView(await file.slice(0, 256 * 1024).arrayBuffer());
  const text = (at: number, length: number) => String.fromCharCode(...Array.from({ length }, (_, i) => v.getUint8(at + i)));
  try {
    if (v.getUint16(0) !== 0xffd8) return null;
    for (let at = 2; v.getUint8(at) === 0xff; at += 2 + v.getUint16(at + 2)) {
      if (v.getUint8(at + 1) !== 0xe1 || text(at + 4, 4) !== "Exif") continue;
      const base = at + 10, little = text(base, 2) === "II";
      const find = (table: number, tag: number) => {
        for (let i = 0; i < v.getUint16(table, little); i++) {
          const entry = table + 2 + i * 12;
          if (v.getUint16(entry, little) === tag) return base + v.getUint32(entry + 8, little);
        }
        return null;
      };
      const more = find(base + v.getUint32(base + 4, little), 0x8769);
      const original = more && find(more, 0x9003);
      const found = original && text(original, 10).match(/^(\d{4}):(\d\d):(\d\d)$/);
      return found && found[1] !== "0000" ? `${found[1]}-${found[2]}-${found[3]}` : null;
    }
  } catch { /* cut short or damaged: the person types the date */ }
  return null;
}
