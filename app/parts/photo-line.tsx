import { useEffect, useRef, useState } from "react";
import { shrink, type Photos } from "../days/photo.ts";
import { useWords } from "../i18n/index.ts";

/** The photo and the few words that make a day. */
export function PhotoAndLine({ photos, line, onPhotos, onLine, onBusy }: {
  photos: Photos | null; line: string;
  onPhotos: (p: Photos) => void; onLine: (l: string) => void; onBusy?: (busy: boolean) => void;
}) {
  const { t } = useWords();
  const [url, setUrl] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "working" | "bad">("idle");
  const turn = useRef(0);

  useEffect(() => {
    if (!photos) return setUrl(null);
    const made = URL.createObjectURL(photos.screen);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [photos]);

  async function choose(file: File | undefined) {
    if (!file) return;
    const mine = ++turn.current;
    setState("working");
    onBusy?.(true);
    try {
      const made = await shrink(file);
      if (mine === turn.current) { onPhotos(made); setState("idle"); }
    } catch {
      if (mine === turn.current) setState("bad");
    }
    if (mine === turn.current) onBusy?.(false);
  }

  return (
    <div className="stack">
      <label className="picker" data-filled={url ? true : undefined}>
        {url && <img src={url} alt={t.log.alt} />}
        <span>{state === "working" ? t.log.working : url ? t.log.changePhoto : t.log.addPhoto}</span>
        <input type="file" accept="image/*" aria-label={url ? t.log.changePhoto : t.log.addPhoto} onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      {state === "bad" && <p role="alert">{t.share.badPhoto}</p>}
      <label className="field">
        <span>{t.log.line}</span>
        <textarea rows={2} maxLength={280} value={line} placeholder={photos ? t.log.lineHint : undefined} onChange={(e) => onLine(e.target.value)} />
      </label>
    </div>
  );
}
