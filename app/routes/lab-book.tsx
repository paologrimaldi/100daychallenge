import { useEffect, useState } from "react";
import { useWords } from "../i18n/index.ts";
import { LabPage, Report } from "../lab/ui.tsx";

type Run = {
  status: string;
  output?: { bytes: number; parts: number; largestChunk: number; openMs: number; totalMs: number };
  error?: { message: string } | null;
};

const SAVED = "lab-book";

export default function LabBook() {
  const { t, lang } = useWords();
  const [paper, setPaper] = useState<"letter" | "a4">("letter");
  const [id, setId] = useState<string | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => setId(localStorage.getItem(SAVED)), []);

  useEffect(() => {
    if (!id) return;
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const look = async () => {
      const response = await fetch(`/api/lab/book/${id}`).catch(() => null);
      if (stopped) return;
      if (response?.status === 404) {
        localStorage.removeItem(SAVED);
        return setId(null);
      }
      const next: Run | null = response?.ok ? await response.json() : null;
      if (stopped) return;
      if (next) setRun(next);
      if (!next || !["complete", "errored", "terminated"].includes(next.status)) timer = setTimeout(look, 3000);
    };
    look();
    return () => { stopped = true; clearTimeout(timer); };
  }, [id]);

  async function make() {
    setFailed(false);
    setRun({ status: "queued" });
    try {
      const response = await fetch("/api/lab/book", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paper, lang }),
      });
      if (!response.ok) throw new Error(String(response.status));
      const { id }: { id: string } = await response.json();
      localStorage.setItem(SAVED, id);
      setId(id);
    } catch {
      setRun(null);
      setFailed(true);
    }
  }

  const done = run?.status === "complete" && run.output;
  const broken = failed || run?.status === "errored" || run?.status === "terminated";
  const busy = !!run && !done && !broken;
  const mb = (n: number) => (n / 1e6).toLocaleString(lang, { maximumFractionDigits: 1 });
  const sec = (n: number) => (n / 1000).toLocaleString(lang, { maximumFractionDigits: 0 });

  return (
    <LabPage title={t.lab.book} why={t.book.intro}>
      <fieldset className="choice" disabled={busy}>
        <legend>{t.book.paper}</legend>
        {(["letter", "a4"] as const).map((p) => (
          <label key={p}>
            <input type="radio" name="paper" checked={paper === p} onChange={() => setPaper(p)} />
            <span>{t.book[p]}</span>
          </label>
        ))}
      </fieldset>
      <div className="stack">
        <button type="button" className="button" disabled={busy} onClick={make}>{t.book.make}</button>
        <a className="button quiet" href={`/api/lab/book/print?paper=${paper}&lang=${lang}`}>{t.book.preview}</a>
      </div>
      <div role="status" className="stack">
        {busy && <p>{t.book.making}</p>}
        {broken && <p>{t.book.failed}</p>}
        {done && (
          <>
            <h2>{t.book.done}</h2>
            <p>{t.book.size}: {t.book.megabytes(mb(done.bytes))}. {t.book.time}: {t.book.seconds(sec(done.totalMs))}.</p>
            <a className="button" href={`/api/lab/book/${id}/file`}>{t.book.open}</a>
          </>
        )}
      </div>
      {run && (
        <Report
          facts={{
            status: run.status,
            ...(done && {
              bytes: done.bytes, "stored in parts": done.parts, "largest piece": done.largestChunk,
              "page opened in ms": done.openMs, "total ms": done.totalMs,
            }),
            problem: run.error?.message,
          }}
        />
      )}
    </LabPage>
  );
}
