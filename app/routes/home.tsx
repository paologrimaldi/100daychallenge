import { useEffect, useState } from "react";
import { redirect, useRevalidator, useSearchParams } from "react-router";
import type { Route } from "./+types/home";
import { followedRoads, newCheers, roadOf, zonesOf } from "../../workers/data.ts";
import { callersOf, circlesOf, gatesOf, journalsOf, moodsOf, oathOf, witnessesOf } from "../../workers/gates.ts";
import { requestContext } from "../context.ts";
import { post, zoneHere } from "../days/here.ts";
import { keepPages, sendWaiting } from "../days/outbox.ts";
import { cameBackAtOnce, daysBetween, numberOf } from "../days/rules.ts";
import { flames, pastOf, show, standingOf, useOwnRoad } from "../days/view.ts";
import { useWords } from "../i18n/index.ts";
import { LanguageSwitch } from "../lab/ui.tsx";
import { DaysGrid } from "../parts/days-grid.tsx";
import { FirstSteps, OwnGates } from "../parts/home-more.tsx";
import { InstallGuide } from "../parts/install.tsx";
import { Tabs } from "../parts/nav.tsx";
import { RoadView } from "../parts/road-view.tsx";
import { Wordmark } from "../parts/wordmark.tsx";

export async function loader({ context }: Route.LoaderArgs) {
  const { env, me } = context.get(requestContext);
  if (!me) return null;
  const now = Date.now();
  const road = await roadOf(env.DB, me, now);
  if (!road) throw redirect("/start");
  const seen = show(road, zonesOf(road.person, now), now);
  const { attempts } = road.standing;
  const cheers = (await newCheers(env.DB, road.journey.id, now)).map((c) => ({ ...c, number: numberOf(c.date, attempts)?.number ?? null }));
  const id = road.journey.id;
  const [open] = road.standing.open;
  const [journals, moods, witnesses, circles, callers, followed] = await Promise.all([
    journalsOf(env.DB, id), moodsOf(env.DB, road, true), witnessesOf(env.DB, id), circlesOf(env.DB, me), open ? callersOf(env.DB, id, open) : [], followedRoads(env.DB, me, now),
  ]);
  const gates = gatesOf(attempts).map((g) => {
    const j = journals.find((one) => one.first === g.first && one.stage === g.stage);
    return { stage: g.stage, first: g.first, date: g.date, attempt: g.attempt, mood: j?.mood ?? null, told: !!j && !!(j.words || j.voice || j.mood), shared: !!j?.shared };
  });
  const friends = followed.map((r) => ({ name: r.person.name, day: flames(r.standing) })).filter((f) => f.day > 0);
  const oath = oathOf(road);
  return {
    road: seen, cheers, friends, moods, gates, callers: [...new Set(callers)], letterOpen: !!oath.letter,
    steps: { oath: !!(oath.reason || oath.moment || oath.minimum), witness: witnesses.length > 0, reminder: !!road.person.remind_at, circle: circles.length > 0 },
  };
}

export default function Home({ loaderData }: Route.ComponentProps) {
  return loaderData ? <MyRoad {...loaderData} /> : <Welcome />;
}

function Welcome() {
  const { t } = useWords();
  return (
    <main className="hero">
      <RoadView day={34} />
      <div className="hero-top welcome">
        <nav className="bar end"><LanguageSwitch /></nav>
        <Wordmark as="h1" />
      </div>
      <div className="hero-words">
        <p className="promise">{t.home.line}</p>
        <p className="how">{t.home.how}</p>
        <a className="button" href="/start">{t.home.start}</a>
        <a className="plain" href="/in">{t.home.haveAccount}</a>
      </div>
    </main>
  );
}

function MyRoad({ road, cheers, friends, moods, gates, callers, letterOpen, steps }: NonNullable<Route.ComponentProps["loaderData"]>) {
  const { t, lang } = useWords();
  const [params] = useSearchParams();
  const lit = params.get("lit");
  const { revalidate } = useRevalidator();
  const { waiting, standing: s } = useOwnRoad(road);
  const [trouble, setTrouble] = useState<"unsent" | "signedOut" | null>(null);

  useEffect(() => {
    navigator.serviceWorker?.register("/sw.js").catch(() => {});
    (navigator as any).clearAppBadge?.().catch(() => {});
    if (road.zones[0] !== zoneHere()) post("/api/here", { zone: zoneHere(), lang }).then((r) => { if (r.ok) revalidate(); });
    const flush = async () => {
      const results = await sendWaiting();
      if (results.some((r) => r.state === "too-late")) setTrouble("unsent");
      if (results.some((r) => r.state === "signed-out")) setTrouble("signedOut");
      if (results.some((r) => r.state === "sent")) revalidate();
    };
    flush();
    keepPages().catch(() => {});
    window.addEventListener("online", flush);
    return () => window.removeEventListener("online", flush);
  }, []);

  const day = flames(s);
  const justLit = lit && (road.days.some((d) => d.date === lit) || waiting.some((w) => w.day === lit)) ? numberOf(lit, s.attempts)?.number : null;
  const fresh = !s.current && s.total > 0 && !s.complete;
  const best = Math.max(0, ...s.attempts.map((a) => a.days.length));
  const openNumber = s.open.length && s.current ? daysBetween(s.current.first, s.open[0]) + 1 : null;
  const title = s.complete ? t.days.arrived
    : fresh ? t.days.resetTitle
    : !s.total ? road.habit
    : day % 10 === 0 && s.todayDone ? t.days.atGate(day / 10)
    : t.days.toGate(10 - (day % 10));
  const words = fresh ? t.days.resetText(s.total, best)
    : openNumber ? t.days.open(openNumber)
    : !s.total ? t.days.before
    : justLit === 1 && s.current && cameBackAtOnce(s.current, s.attempts) ? t.days.cameBackText
    : s.todayDone && !s.complete ? t.days.doneToday
    : road.habit;

  // Offered on the gate day itself, and until something has been told.
  const gate = gates[gates.length - 1];
  const untold = gate && !gate.told && (gate.date === s.today || gate.date === lit) && !openNumber ? gate : null;
  const called = openNumber && callers.length ? t.call.from(new Intl.ListFormat(lang).format(callers.slice(0, 4))) : "";

  return (
    <>
      <main>
        <section className="hero">
          <RoadView day={day} kindle={!!justLit && justLit === day} past={pastOf(s)} moods={moods} friends={friends} />
          <div className="hero-top"><Tabs here="home" /></div>
          <div className="hero-words">
            <h1>{title}</h1>
            <p>{words}</p>
            {called && <p><strong>{called}</strong></p>}
            {untold && <a className="button" href={`/gate/${untold.stage}?first=${untold.first}`}>{t.gate.tell}</a>}
            {justLit && !openNumber
              ? <a className={untold ? "button quiet" : "button"} href={`/r/${road.slug}/${lit}`}>{t.days.share(justLit)}</a>
              : s.next
                ? <a className="button" href="/log">{openNumber ? t.days.lateButton(s.next.number) : t.days.light(s.next.number)}</a>
                : day > 0 && s.todayDone && <a className="button quiet" href={`/r/${road.slug}/${s.today}`}>{t.days.see(day)}</a>}
            <div role="status">
              {waiting.length > 0 && !trouble && <p className="soft">{t.days.waiting}</p>}
              {trouble && <p>{trouble === "signedOut" ? <a href="/in">{t.days.signedOut}</a> : t.days.unsent}</p>}
            </div>
          </div>
        </section>
        {(cheers.length > 0 || s.total > 0) && (
          <div className="page wide-gaps">
            {letterOpen && day < 60 && <a className="envelope" href="/oath#letter"><svg viewBox="0 0 120 76" aria-hidden="true"><path d="M2 30L60 2L118 30V74H2Z" /><path d="M2 32L60 60L118 32" /></svg><strong>{t.letter.read}</strong><span className="soft">{t.letter.readyHint}</span></a>}
            {s.complete && <section className="stack"><h2>{t.relay.title}</h2><p>{t.relay.passHint}</p><a className="button quiet" href="/relay">{t.relay.pass}</a></section>}
            {cheers.length > 0 && (
              <section className="stack">
                <h2>{t.days.cheersTitle}</h2>
                <ul className="cheers">
                  {cheers.map((c) => (
                    <li key={c.id}>
                      <a href={`/r/${road.slug}/${c.date}`}><span><strong>{c.name}</strong>{c.number && <span className="soft"> · {t.days.day(c.number)}</span>}<br />{c.words || t.voice.note}</span></a>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <OwnGates gates={gates} />
            <FirstSteps {...steps} />
            <InstallGuide />
            {road.days.length > 0 && (
              <section className="stack roomy">
                <h2>{t.days.all}</h2>
                <DaysGrid road={road} standing={standingOf(road)} />
              </section>
            )}
          </div>
        )}
      </main>
    </>
  );
}
