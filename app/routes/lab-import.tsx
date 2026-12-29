import { useEffect, useState } from "react";
import type { Route } from "./+types/lab-import";
import { roadOf } from "../../workers/data.ts";
import { requestContext } from "../context.ts";
import { zoneHere } from "../days/here.ts";
import { shrink, type Photos } from "../days/photo.ts";
import { addDays, dayAt } from "../days/rules.ts";
import { takenOn } from "../days/taken.ts";
import { useBookWords } from "../i18n/book.ts";
import { useWords } from "../i18n/index.ts";
import { LabPage } from "../lab/ui.tsx";

type State = "new" | "saving" | "done" | "exists" | "future" | "failed";
type Item = { key: number; day: string; line: string; photos: Photos | null; url: string; state: State };

export async function loader({ context }: Route.LoaderArgs) {
  const { env, me } = context.get(requestContext);
  return { member: !!me && !!(await roadOf(env.DB, me)) };
}

let keys = 0;

export default function Import({ loaderData }: Route.ComponentProps) {
  const t = useBookWords().import;
  const { t: app } = useWords();
  const [items, setItems] = useState<Item[]>([]);
  const [working, setWorking] = useState<[number, number] | null>(null);
  const [bad, setBad] = useState(false);
  const [saving, setSaving] = useState(false);
  const [today, setToday] = useState("");
  useEffect(() => setToday(dayAt(Date.now(), zoneHere())), []);
  const change = (key: number, part: Partial<Item>) => setItems((old) => old.map((i) => (i.key === key ? { ...i, ...part } : i)));

  async function choose(files: File[]) {
    setBad(false);
    for (const [n, file] of files.entries()) {
      setWorking([n + 1, files.length]);
      try {
        const [day, photos] = [await takenOn(file), await shrink(file)];
        const item: Item = { key: ++keys, day: day ?? "", line: "", photos, url: URL.createObjectURL(photos.thumb), state: "new" };
        setItems((old) => [...old, item].sort((a, b) => (a.day < b.day ? -1 : 1)));
      } catch { setBad(true); }
    }
    setWorking(null);
  }

  async function save() {
    setSaving(true);
    for (const item of items) {
      if (item.state === "done" || item.state === "exists") continue;
      change(item.key, { state: "saving" });
      const form = new FormData();
      form.set("day", item.day);
      form.set("line", item.line);
      for (const [size, blob] of Object.entries(item.photos ?? {})) form.set(size, blob, `${size}.jpg`);
      const answer = await fetch("/api/lab/import", { method: "POST", body: form }).catch(() => null);
      const why = answer?.ok ? null : (await answer?.json<{ why: string }>().catch(() => null))?.why;
      change(item.key, { state: answer?.ok ? "done" : why === "exists" ? "exists" : why === "day" ? "future" : "failed" });
    }
    setSaving(false);
  }

  const left = items.filter((i) => i.state !== "done" && i.state !== "exists");
  const twice = (item: Item) => !!item.day && items.some((i) => i !== item && i.day === item.day);
  const ready = left.length > 0 && left.every((i) => i.day && (i.photos || i.line.trim()) && !twice(i));
  const says = (i: Item) => (twice(i) && i.state === "new" ? t.twice : i.state === "new" || i.state === "saving" ? "" : t[i.state]);

  return (
    <LabPage title={t.title} why={t.intro}>
      {!loaderData.member ? <><p>{t.signIn}</p><a className="button" href="/in">{app.home.haveAccount}</a></> : (
        <>
          <label className="picker small">
            <span>{working ? t.working(...working) : t.choose}</span>
            <input type="file" accept="image/*" multiple disabled={!!working || saving} aria-label={t.choose} onChange={(e) => { choose([...(e.target.files ?? [])]); e.target.value = ""; }} />
          </label>
          {bad && <p role="alert">{app.share.badPhoto}</p>}
          <ul className="imports">
            {items.map((item) => (
              <li key={item.key}>
                {item.url ? <img src={item.url} alt="" /> : <span />}
                <div className="stack">
                  <label className="field"><span>{t.date}</span><input type="date" required min={today && addDays(today, -200)} max={today} value={item.day} disabled={saving || item.state === "done"} onChange={(e) => change(item.key, { day: e.target.value, state: "new" })} /></label>
                  <label className="field"><span>{t.line}</span><input type="text" maxLength={280} value={item.line} disabled={saving || item.state === "done"} onChange={(e) => change(item.key, { line: e.target.value })} /></label>
                  <p role="status">{says(item)}</p>
                  {item.state !== "done" && <button type="button" className="plain" disabled={saving} onClick={() => setItems((old) => old.filter((i) => i !== item))}>{t.drop}</button>}
                </div>
              </li>
            ))}
          </ul>
          <button type="button" className="button quiet" disabled={saving} onClick={() => setItems((old) => [...old, { key: ++keys, day: "", line: "", photos: null, url: "", state: "new" }])}>{t.words}</button>
          {left.length > 0 && <button type="button" className="button" disabled={!ready || saving || !!working} onClick={save}>{saving ? t.saving : t.save(left.length)}</button>}
          {items.length > 0 && !left.length && <><p role="status">{t.all}</p><a className="button" href="/">{t.road}</a></>}
        </>
      )}
    </LabPage>
  );
}
