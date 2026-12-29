import { useEffect, useState } from "react";
import { useWords } from "../i18n/index.ts";
import { drawStory } from "../story/draw.ts";

/** A plain night for days that have words but no photo. */
async function nightSky(): Promise<ImageBitmap> {
  const canvas = document.createElement("canvas");
  canvas.width = 540;
  canvas.height = 960;
  const ctx = canvas.getContext("2d")!;
  const css = getComputedStyle(document.documentElement);
  const sky = ctx.createLinearGradient(0, 0, 0, 960);
  sky.addColorStop(0, css.getPropertyValue("--night").trim());
  sky.addColorStop(1, css.getPropertyValue("--ridge").trim());
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 540, 960);
  return createImageBitmap(canvas);
}

export function ShareDay({ day, number, slug }: { day: { photo: string | null; line: string }; number: number; slug: string }) {
  const { t } = useWords();
  const [picture, setPicture] = useState<{ file: File; url: string } | null>(null);
  const [able, setAble] = useState(true);
  const [said, setSaid] = useState<string[]>([]);

  // Drawn as soon as the page opens: iPhone only shares if nothing is left to do after the tap.
  useEffect(() => {
    let gone = false;
    let url = "";
    (async () => {
      const photo = day.photo ? await fetch(`/photo/${day.photo}/screen.jpg`).then((r) => r.blob()).then(createImageBitmap) : await nightSky();
      const blob = await drawStory({ photo, day: number, line: day.line, address: location.host, words: t.story });
      if (gone) return;
      const file = new File([blob], `100-day-challenge-${number}.jpg`, { type: "image/jpeg" });
      url = URL.createObjectURL(blob);
      setAble(!!navigator.canShare?.({ files: [file] }));
      setPicture({ file, url });
    })().catch((e) => console.error(e));
    return () => { gone = true; if (url) URL.revokeObjectURL(url); };
  }, [day.photo, day.line, number, t]);

  function share() {
    if (!picture) return;
    const copying = navigator.clipboard?.writeText(`${location.origin}/r/${slug}`) ?? Promise.reject(new Error("no clipboard"));
    const sharing = navigator.share({ files: [picture.file] });
    copying.then(() => setSaid([t.share.link]), () => setSaid([t.share.noLink]));
    sharing.catch((e) => { if (e?.name !== "AbortError") setSaid((old) => [...old, t.share.failed]); });
  }

  return (
    <section className="stack">
      {able
        ? <button type="button" className="button" disabled={!picture} onClick={share}>{picture ? t.share.send : t.share.preparing}</button>
        : picture && <a className="button" href={picture.url} download={picture.file.name}>{t.share.save}</a>}
      <div role="status">{said.map((s) => <p key={s} className="soft">{s}</p>)}</div>
    </section>
  );
}
