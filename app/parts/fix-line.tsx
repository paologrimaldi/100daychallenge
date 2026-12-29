import { useState, type FormEvent } from "react";
import { post } from "../days/here.ts";
import { useBookWords } from "../i18n/book.ts";

/** Lets the owner correct a day's words at any time. The day itself does not change. */
export function FixLine({ slug, day, line, photo, onSaved }: { slug: string; day: string; line: string; photo: boolean; onSaved: (line: string) => void }) {
  const t = useBookWords().fix;
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(line);
  const [problem, setProblem] = useState("");

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft.trim() && !photo) return setProblem(t.empty);
    const { ok, data } = await post("/api/line", { road: slug, day, line: draft });
    if (!ok) return setProblem(t.failed);
    onSaved(data.line);
    setProblem("");
    setOpen(false);
  }

  if (!open) return <button type="button" className="plain" onClick={() => { setDraft(line); setOpen(true); }}>{t.open}</button>;
  return (
    <form className="stack" onSubmit={save}>
      <label className="field"><span>{t.label}</span><textarea autoFocus rows={3} maxLength={280} value={draft} onChange={(e) => setDraft(e.target.value)} /></label>
      <p role="alert">{problem}</p>
      <button className="button quiet">{t.save}</button>
    </form>
  );
}
