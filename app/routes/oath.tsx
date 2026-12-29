import { useEffect, useState, type FormEvent } from "react";
import { redirect } from "react-router";
import type { Route } from "./+types/oath";
import { roadOf } from "../../workers/data.ts";
import { oathOf, witnessesOf } from "../../workers/gates.ts";
import { requestContext } from "../context.ts";
import { post } from "../days/here.ts";
import { useWords } from "../i18n/index.ts";
import { handOver } from "../parts/hand-over.ts";
import { BackBar } from "../parts/nav.tsx";

export async function loader({ context }: Route.LoaderArgs) {
  const { env, me } = context.get(requestContext);
  if (!me) throw redirect("/in");
  const road = await roadOf(env.DB, me);
  if (!road) throw redirect("/start");
  return { habit: road.journey.habit, oath: oathOf(road), witnesses: await witnessesOf(env.DB, road.journey.id) };
}

export default function OathPage({ loaderData: d }: Route.ComponentProps) {
  const { t } = useWords();
  return (
    <main className="page wide-gaps">
      <BackBar to="/" />
      {d.oath.letter && <section id="letter" className="stack letter"><h2>{t.letter.opened}</h2><p className="written">{d.oath.letter}</p></section>}
      <Oath habit={d.habit} oath={d.oath} />
      <Witnesses habit={d.habit} first={d.witnesses} />
      {!d.oath.letter && <Letter sealed={d.oath.sealed} />}
    </main>
  );
}

function Oath({ habit, oath }: { habit: string; oath: { reason: string; moment: string; minimum: string } }) {
  const { t } = useWords();
  const [text, setText] = useState({ reason: oath.reason, moment: oath.moment, minimum: oath.minimum });
  const [made, setMade] = useState(!!(oath.reason || oath.moment || oath.minimum));
  const [said, setSaid] = useState<"" | "saved" | "failed">("");
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const change = (part: Partial<typeof text>) => { setText((old) => ({ ...old, ...part })); setSaid(""); };

  async function save(event: FormEvent) {
    event.preventDefault();
    const { ok } = await post("/api/oath", text);
    setSaid(ok ? "saved" : "failed");
    if (ok) setMade(true);
  }

  return (
    <form className="stack roomy" onSubmit={save}>
      <header className="stack">
        <h1>{t.oath.title}</h1>
        <p className="pledge">{t.oath.promise(habit)}</p>
        {!made && <p className="soft">{t.oath.intro}</p>}
      </header>
      <label className="field"><span>{t.oath.reason}</span><textarea rows={2} readOnly={!ready} maxLength={400} value={text.reason} placeholder={t.oath.reasonSample} onChange={(e) => change({ reason: e.target.value })} /></label>
      <label className="field"><span>{t.oath.moment}</span><input type="text" readOnly={!ready} maxLength={80} value={text.moment} placeholder={t.oath.momentSample} onChange={(e) => change({ moment: e.target.value })} /></label>
      <label className="field"><span>{t.oath.minimum}</span><input type="text" readOnly={!ready} maxLength={120} value={text.minimum} placeholder={t.oath.minimumSample} onChange={(e) => change({ minimum: e.target.value })} /></label>
      <p className="soft">{t.oath.who}</p>
      <p role="status">{said && t.oath[said]}</p>
      <button className={made ? "button quiet" : "button"} disabled={!ready || !Object.values(text).some((v) => v.trim())}>{made ? t.oath.change : t.oath.save}</button>
    </form>
  );
}

function Witnesses({ habit, first }: { habit: string; first: Awaited<ReturnType<typeof witnessesOf>> }) {
  const { t } = useWords();
  const [list, setList] = useState(first);
  const [name, setName] = useState("");
  const [said, setSaid] = useState("");
  const send = async (token: string) => setSaid((await handOver(t.witness.invite(habit), `${location.origin}/w/${token}`)) === "copied" ? t.witness.copied : "");

  async function add(event: FormEvent) {
    event.preventDefault();
    const { ok, data } = await post("/api/witness", { name });
    if (!ok) return setSaid(t.oath.failed);
    setList((old) => [...old, data.witness]);
    setName("");
    await send(data.witness.token);
  }

  async function remove(id: string) {
    if ((await post("/api/witness/remove", { id })).ok) setList((old) => old.filter((w) => w.id !== id));
  }

  return (
    <section className="stack">
      <h2>{t.witness.title}</h2>
      <p className="soft">{t.witness.intro}</p>
      {list.length > 0 && (
        <ul className="lines">
          {list.map((w) => (
            <li key={w.id}>
              <span><strong>{w.name}</strong><span className="soft">{w.signed_at ? t.witness.signed : t.witness.waiting}</span>{w.words && <span>“{w.words}”</span>}</span>
              {!w.signed_at && <button type="button" className="plain" onClick={() => send(w.token)}>{t.witness.send}</button>}
              <button type="button" className="plain" aria-label={t.witness.removeOf(w.name)} onClick={() => remove(w.id)}>{t.witness.remove}</button>
            </li>
          ))}
        </ul>
      )}
      {list.length < 3 && (
        <form className="stack" onSubmit={add}>
          <label className="field"><span>{t.witness.name}</span><input type="text" required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /></label>
          <button className="button quiet" disabled={!name.trim()}>{t.witness.add}</button>
        </form>
      )}
      <p role="status">{said}</p>
    </section>
  );
}

function Letter({ sealed: before }: { sealed: boolean }) {
  const { t } = useWords();
  const [sealed, setSealed] = useState(before);
  const [writing, setWriting] = useState(!before);
  const [letter, setLetter] = useState("");
  const [failed, setFailed] = useState(false);

  async function seal(event: FormEvent) {
    event.preventDefault();
    const { ok } = await post("/api/letter", { letter });
    setFailed(!ok);
    if (ok) { setSealed(true); setWriting(false); setLetter(""); }
  }

  return (
    <section className="stack">
      <h2>{t.letter.title}</h2>
      {sealed && !writing && (
        <div className="envelope" role="status">
          <svg viewBox="0 0 120 76" aria-hidden="true"><rect x="1.5" y="1.5" width="117" height="73" rx="6" /><path d="M3 5L60 44L117 5" /><circle cx="60" cy="42" r="11" /></svg>
          <p>{t.letter.sealed}</p>
          <button type="button" className="plain" onClick={() => setWriting(true)}>{t.letter.again}</button>
        </div>
      )}
      {writing && (
        <form className="stack" onSubmit={seal}>
          <p className="soft">{sealed ? t.letter.againHint : t.letter.intro}</p>
          <label className="field"><span>{t.letter.label}</span><textarea rows={7} maxLength={3000} value={letter} onChange={(e) => setLetter(e.target.value)} /></label>
          <button className="button quiet" disabled={!letter.trim()}>{t.letter.seal}</button>
        </form>
      )}
      <p role="alert">{failed && t.oath.failed}</p>
    </section>
  );
}
