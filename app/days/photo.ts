/** The three copies of a photo. Drawing them again also drops the location the camera stored. */
export type Photos = { print: Blob; screen: Blob; thumb: Blob };
const LONG_SIDE = { print: [2400, 0.86], screen: [1440, 0.8], thumb: [320, 0.72] } as const;

export async function shrink(file: Blob): Promise<Photos> {
  const source = await createImageBitmap(file, { imageOrientation: "from-image" });
  const canvas = document.createElement("canvas");
  const make = (long: number, quality: number) => {
    const scale = Math.min(1, long / Math.max(source.width, source.height));
    canvas.width = Math.round(source.width * scale);
    canvas.height = Math.round(source.height * scale);
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = "#fff"; // see-through pictures get a page behind them
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return new Promise<Blob>((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error("no picture"))), "image/jpeg", quality));
  };
  const photos = {} as Photos;
  // One after the other: iPhone runs out of canvas memory with several large ones.
  for (const [name, [long, quality]] of Object.entries(LONG_SIDE)) photos[name as keyof Photos] = await make(long, quality);
  source.close();
  canvas.width = canvas.height = 0;
  return photos;
}
