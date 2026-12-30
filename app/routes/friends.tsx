import { useState, type FormEvent } from "react";
import { redirect } from "react-router";
import type { Route } from "./+types/friends";
import { followedRoads, roadOf, zonesOf } from "../../workers/data.ts";
import { calledToday, circlesOf, relayOf } from "../../workers/gates.ts";
import { requestContext } from "../context.ts";
import { post } from "../days/here.ts";
import { flames, show, standingOf } from "../days/view.ts";
import { useWords } from "../i18n/index.ts";
import { Flame } from "../lab/ui.tsx";
import { CallButton } from "../parts/call.tsx";
import { Tabs } from "../parts/nav.tsx";

export async function loader({ context }: Route.LoaderArgs) {
  const { env, me } = context.get(requestContext);
  if (!me) throw redirect("/in");
  const now = Date.now();
  const mine = await roadOf(env.DB, me, now);
  if (!mine) throw redirect("/start");
  const [followed, called, circles, relay] = await Promise.all([followedRoads(env.DB, me, now), calledToday(env.DB, me, now), circlesOf(env.DB, me), relayOf(env.DB, me)]);
  const roads = followed.map((r) => ({ ...show(r, zonesOf(r.person, now), now), called: called.has(`${r.journey.id} ${r.standing.open[0]}`) }));
  return { slug: mine.journey.slug, habit: mine.journey.habit, roads, circles, torches: relay.count };
}

export default function Friends({ loaderData }: Route.ComponentProps) {
  const { slug, habit, roads, circles, torches } = loaderData;
  const { t } = useWords();
  const [copied, setCopied] = useState(false);

  function invite() {
    const url = `${location.origin}/r/${slug}`;
    if (navigator.share) navigator.share({ text: t.friends.inviteText(habit), url }).catch(() => {});
    else navigator.clipboard?.writeText(url).then(() => setCopied(true), () => {});
  }

  // Whoever may lose their run today comes first.
  const seen = roads.map((road) => ({ road, s: standingOf(road) })).sort((a, b) => b.s.open.length - a.s.open.length);
  return (
    <main className="page">
      <Tabs here="friends" />
      <h1>{t.friends.title}</h1>
      {seen.length
        ? (
          <ul className="people">
            {seen.map(({ road, s }) => {
              const day = flames(s);
              const latest = road.days[road.days.length - 1];
              const state = s.complete ? t.friend.arrived : s.open.length ? t.friends.risk : s.todayDone ? t.friends.lit : s.current ? t.friends.notYet : s.total ? t.friends.again : t.friend.notStarted;
              return (
                <li key={road.slug}>
                  <a href={s.open.length && latest ? `/r/${road.slug}/${latest.date}` : `/r/${road.slug}`}>
                    {latest?.photo ? <img src={`/photo/${latest.photo}/thumb.jpg`} alt="" loading="lazy" /> : <span className="no-face"><Flame /></span>}
                    <span>
                      <strong>{road.name}</strong>{day > 0 && <> · {t.days.day(day)}</>}
                      <span className="soft">{road.habit}</span>
                      <span data-risk={s.open.length > 0 || undefined}>{state}</span>
                    </span>
                  </a>
                  {s.open.length > 0 && <CallButton slug={road.slug} name={road.name} called={road.called} />}
                </li>
              );
            })}
          </ul>
        )
        : <p>{t.friends.none}</p>}
      <button type="button" className="button" onClick={invite}>{t.friends.invite}</button>
      <p role="status" className="soft">{copied ? t.friends.copied : ""}</p>
      <Circles circles={circles} />
      <section className="stack">
        <h2>{t.relay.title}</h2>
        <p>{torches ? t.relay.count(torches) : t.relay.intro}</p>
        <a className="button quiet" href="/relay">{t.relay.see}</a>
      </section>
    </main>
  );
}

function Circles({ circles }: { circles: { slug: string; name: string; people: number; total: number }[] }) {
  const { t } = useWords();
  const [name, setName] = useState("");
  const [problem, setProblem] = useState("");
  async function make(event: FormEvent) {
    event.preventDefault();
    const { ok, data } = await post("/api/circle", { name });
    if (ok) location.assign(`/circle/${data.slug}`);
    else setProblem(data?.why === "too-many" ? t.circle.tooMany : t.circle.failed);
  }
  return (
    <section className="stack">
      <h2>{t.circle.title}</h2>
      <p className="soft">{t.circle.intro}</p>
      {circles.length > 0 && (
        <ul className="steps">
          {circles.map((c) => <li key={c.slug}><a href={`/circle/${c.slug}`}><Flame /><span><strong>{c.name}</strong><span>{t.circle.together(c.total)}</span><span className="soft">{t.circle.people(c.people)}</span></span></a></li>)}
        </ul>
      )}
      {circles.length < 5 && (
        <form className="stack" onSubmit={make}>
          <label className="field"><span>{t.circle.name}</span><input type="text" required maxLength={40} value={name} placeholder={t.circle.nameSample} onChange={(e) => setName(e.target.value)} /></label>
          <button className="button quiet" disabled={!name.trim()}>{t.circle.create}</button>
        </form>
      )}
      <p role="alert">{problem}</p>
    </section>
  );
}
