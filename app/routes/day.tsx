import { useEffect, useRef, useState, type FormEvent } from "react";
import { data } from "react-router";
import type { Route } from "./+types/day";
import { cheersOf, personOf, roadAt } from "../../workers/data.ts";
import { requestContext } from "../context.ts";
import { post } from "../days/here.ts";
import { numberOf } from "../days/rules.ts";
import { langOf, useWords, words } from "../i18n/index.ts";
import { Flame } from "../lab/ui.tsx";
import { FixLine } from "../parts/fix-line.tsx";
import { BackBar } from "../parts/nav.tsx";
import { ShareDay } from "../parts/share-day.tsx";
import { RobotCheck } from "../parts/robot-check.tsx";

export async function loader({ params, request, context }: Route.LoaderArgs) {
  const { env, me } = context.get(requestContext);
  const road = await roadAt(env.DB, params.slug);
  const day = road?.days.find((d) => d.date === params.date);
  if (!road || !day) throw data(null, { status: 404 });
  const { line, photo, late, date } = day;
  const { attempt, number } = numberOf(date, road.standing.attempts)!;
  return {
    slug: road.journey.slug, name: road.person.name, habit: road.journey.habit,
    day: { line, photo, late: !!late, date }, number,
    before: road.days.filter((d) => d.date < attempt.first).length,
    // The arrival picture is made of the whole road.
    road: number === 100 ? attempt.days.map((date) => road.days.find((d) => d.date === date)?.photo ?? null) : [],
    cheers: await cheersOf(env.DB, road.journey.id, date),
    mine: road.person.id === me,
    myName: me ? ((await personOf(env.DB, me))?.name ?? null) : null,
    lang: langOf(request), origin: new URL(request.url).origin,
  };
}

export const meta: Route.MetaFunction = ({ loaderData: d }) => {
  if (!d) return [{ name: "robots", content: "noindex" }];
  const title = `${d.name} · ${words[d.lang].days.day(d.number)}`;
  return [
    { title },
    { name: "robots", content: "noindex" },
    { property: "og:title", content: title },
    { property: "og:description", content: d.day.line || d.habit },
    { property: "og:image", content: `${d.origin}${d.day.photo ? `/photo/${d.day.photo}/screen.jpg` : "/icons/icon-512.png"}` },
  ];
};

export default function DayPage({ loaderData: d }: Route.ComponentProps) {
  const { t, lang } = useWords();
  const [line, setLine] = useState(d.day.line);
  const [cheers, setCheers] = useState(d.cheers);
  const date = new Date(`${d.day.date}T12:00:00Z`).toLocaleDateString(lang, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

  async function remove(id: string) {
    if ((await post("/api/uncheer", { id })).ok) setCheers((old) => old.filter((c) => c.id !== id));
  }

  return (
    <main className="page">
      <BackBar to={d.mine ? "/" : `/r/${d.slug}`} label={d.mine ? t.nav.home : t.friend.title(d.name)} />
      <figure className="day">
        {d.day.photo ? <img src={`/photo/${d.day.photo}/screen.jpg`} alt={line || t.days.day(d.number)} /> : <div className="day-flame"><Flame /></div>}
        <figcaption className="stack">
          <h1>{t.days.day(d.number)}</h1>
          {line && <p className="line">{line}</p>}
          <p className="soft">{date}{d.day.late && ` · ${t.days.late}`}</p>
        </figcaption>
      </figure>
      {d.mine && <ShareDay day={{ photo: d.day.photo, line }} number={d.number} slug={d.slug} before={d.before} road={d.road} />}
      {d.mine && <FixLine slug={d.slug} day={d.day.date} line={line} photo={!!d.day.photo} onSaved={setLine} />}
      <section className="stack">
        <h2>{t.cheer.title}</h2>
        {cheers.length
          ? (
            <ul className="cheers">
              {cheers.map((c) => (
                <li key={c.id}>
                  <p><strong>{c.name}</strong><br />{c.words}</p>
                  {d.mine && <button type="button" className="plain" aria-label={t.cheer.removeOf(c.name)} onClick={() => remove(c.id)}>{t.cheer.remove}</button>}
                </li>
              ))}
            </ul>
          )
          : d.mine && <p className="soft">{t.cheer.none}</p>}
        {!d.mine && <CheerForm slug={d.slug} day={d.day.date} myName={d.myName} onSent={(c) => setCheers((old) => [...old, { ...c, date: d.day.date }])} />}
      </section>
      {!d.mine && !d.myName && <a className="button quiet" href={`/start?from=${d.slug}`}>{t.friend.own}</a>}
    </main>
  );
}

function CheerForm({ slug, day, myName, onSent }: { slug: string; day: string; myName: string | null; onSent: (c: { id: string; name: string; words: string; made_at: number }) => void }) {
  const { t } = useWords();
  const [said, setSaid] = useState("");
  const [name, setName] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  const [check, setCheck] = useState<string | null>(null);
  const [turn, setTurn] = useState(0);
  useEffect(() => { try { setName(localStorage.getItem("cheer-name") ?? ""); } catch { /* private window */ } }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setState("sending");
    try { localStorage.setItem("cheer-name", name); } catch { /* private window */ }
    const { ok, data } = await post("/api/cheer", { slug, day, words: said, name, check });
    setTurn((n) => n + 1); // a check can be used once
    setCheck(null);
    setState(ok ? "sent" : "failed");
    if (ok) { onSent(data); setSaid(""); }
  }

  return (
    <form className="stack" onSubmit={submit}>
      <div className="chips">
        {t.cheer.ready.map((r) => <button key={r} type="button" aria-pressed={said === r} onClick={() => setSaid(r)}>{r}</button>)}
      </div>
      <label className="field"><span>{t.cheer.write}</span><input type="text" required maxLength={200} value={said} onChange={(e) => setSaid(e.target.value)} /></label>
      {!myName && <label className="field"><span>{t.cheer.name}</span><input type="text" required maxLength={40} autoComplete="given-name" value={name} onChange={(e) => setName(e.target.value)} /></label>}
      {!myName && <RobotCheck key={turn} onPass={setCheck} />}
      <p role="status">{state === "sent" ? t.cheer.sent : state === "failed" ? t.cheer.failed : ""}</p>
      <button className="button" disabled={state === "sending" || !said.trim() || (!myName && (!name.trim() || !check))}>{t.cheer.send}</button>
    </form>
  );
}
