import { useEffect, useRef, useState } from "react";
import { useWords } from "../i18n/index.ts";
import { LabPage, Report } from "../lab/ui.tsx";
import { drawStory } from "../story/draw.ts";

type Outcome = "sent" | "cancelled" | "failed" | null;

export default function LabShare() {
  const { t, lang } = useWords();
  const [photo, setPhoto] = useState<ImageBitmap | null>(null);
  const [badPhoto, setBadPhoto] = useState(false);
  const [day, setDay] = useState(34);
  const [line, setLine] = useState(t.share.lineSample);
  const [picture, setPicture] = useState<{ file: File; url: string } | null>(null);
  const [canShare, setCanShare] = useState<boolean | null>(null);
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [linkCopied, setLinkCopied] = useState<boolean | null>(null);
  const [facts, setFacts] = useState<Record<string, unknown>>({});
  const turn = useRef(0);

  useEffect(() => {
    fetch("/lab-sample.jpg").then((r) => r.blob()).then(createImageBitmap).then(setPhoto, () => setBadPhoto(true));
  }, []);

  // The picture is redrawn as things change, so it is always ready before the button is tapped.
  useEffect(() => {
    if (!photo) return;
    const mine = ++turn.current;
    setPicture(null);
    const wait = setTimeout(async () => {
      const started = performance.now();
      const blob = await drawStory({ photo, day, line, address: location.host, words: t.story });
      if (mine !== turn.current) return;
      const file = new File([blob], `100-day-challenge-${day}.jpg`, { type: "image/jpeg" });
      const able = !!navigator.canShare?.({ files: [file] });
      setCanShare(able);
      setPicture({ file, url: URL.createObjectURL(blob) });
      setFacts((old) => ({
        ...old,
        phone: navigator.userAgent,
        "can share pictures": able,
        "opened from Home Screen": matchMedia("(display-mode: standalone)").matches,
        "picture size": `${Math.round(blob.size / 1024)} KB`,
        "drawn in": `${Math.round(performance.now() - started)} ms`,
      }));
    }, 250);
    return () => clearTimeout(wait);
  }, [photo, day, line, t]);

  useEffect(() => () => { if (picture) URL.revokeObjectURL(picture.url); }, [picture]);

  async function choose(file: File | undefined) {
    if (!file) return;
    try {
      setPhoto(await createImageBitmap(file, { imageOrientation: "from-image" }));
      setBadPhoto(false);
    } catch {
      setBadPhoto(true);
    }
  }

  function share() {
    if (!picture) return;
    setOutcome(null);
    // Both start inside the tap and nothing is awaited first: iPhone refuses otherwise.
    const copying = navigator.clipboard?.writeText(`${location.origin}/?lang=${lang}`) ?? Promise.reject(new Error("no clipboard"));
    const sharing = navigator.share({ files: [picture.file] });
    copying.then(
      () => { setLinkCopied(true); setFacts((old) => ({ ...old, "link copied": true })); },
      (e) => { setLinkCopied(false); setFacts((old) => ({ ...old, "link copied": String(e) })); },
    );
    sharing.then(
      () => { setOutcome("sent"); setFacts((old) => ({ ...old, "share result": "handed over" })); },
      (e) => {
        setOutcome(e?.name === "AbortError" ? "cancelled" : "failed");
        setFacts((old) => ({ ...old, "share result": String(e) }));
      },
    );
  }

  const save = picture && <a className="button quiet" href={picture.url} download={picture.file.name}>{t.share.save}</a>;

  return (
    <LabPage title={t.lab.share} why={t.lab.shareWhy}>
      {picture
        ? <img className="preview" src={picture.url} alt={t.share.alt} />
        : <div className="preview" role="status" aria-label={t.share.preparing} />}
      <div className="stack">
        {canShare !== false && (
          <button type="button" className="button" disabled={!picture} onClick={share}>{t.share.send}</button>
        )}
        {canShare === false && <p>{t.share.unsupported}</p>}
        {save}
        <div role="status" className="stack">
          {outcome && <p>{t.share[outcome]}</p>}
          {linkCopied !== null && <p className="soft">{linkCopied ? t.share.link : t.share.noLink}</p>}
        </div>
      </div>
      <div className="stack">
        <label className="button quiet" style={{ position: "relative" }}>
          {t.share.photo}
          <input
            type="file" accept="image/*" aria-label={t.share.photo}
            style={{ position: "absolute", inset: 0, opacity: 0, width: "100%" }}
            onChange={(e) => choose(e.target.files?.[0])}
          />
        </label>
        {badPhoto && <p role="alert">{t.share.badPhoto}</p>}
        <label className="field">
          <span>{t.share.day} {day}</span>
          <input type="range" min={1} max={100} value={day} onChange={(e) => setDay(Number(e.target.value))} />
        </label>
        <label className="field">
          <span>{t.share.line}</span>
          <input type="text" maxLength={140} value={line} onChange={(e) => setLine(e.target.value)} />
        </label>
      </div>
      <Report facts={facts} />
    </LabPage>
  );
}
