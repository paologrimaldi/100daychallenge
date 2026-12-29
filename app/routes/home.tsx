import { useEffect, useState } from "react";
import { redirect, useRevalidator, useSearchParams } from "react-router";
import type { Route } from "./+types/home";
import { newCheers, roadOf, zonesOf } from "../../workers/data.ts";
import { requestContext } from "../context.ts";
import { post, zoneHere } from "../days/here.ts";
import { keepPages, sendWaiting } from "../days/outbox.ts";
import { daysBetween, numberOf } from "../days/rules.ts";
import { flames, show, standingOf, useOwnRoad } from "../days/view.ts";
import { useWords } from "../i18n/index.ts";
import { LanguageSwitch } from "../lab/ui.tsx";
import { DaysGrid } from "../parts/days-grid.tsx";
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
  return { road: seen, cheers };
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

function MyRoad({ road, cheers }: NonNullable<Route.ComponentProps["loaderData"]>) {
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
    : s.todayDone && !s.complete ? t.days.doneToday
    : road.habit;

  return (
    <>
      <main>
        <section className="hero">
          <RoadView day={day} kindle={!!justLit && justLit === day} />
          <div className="hero-top"><Tabs here="home" /></div>
          <div className="hero-words">
            <h1>{title}</h1>
            <p>{words}</p>
            {justLit && !openNumber
              ? <a className="button" href={`/r/${road.slug}/${lit}`}>{t.days.share(justLit)}</a>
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
          <div className="page">
            {cheers.length > 0 && (
              <section className="stack">
                <h2>{t.days.cheersTitle}</h2>
                <ul className="cheers">
                  {cheers.map((c) => (
                    <li key={c.id}>
                      <a href={`/r/${road.slug}/${c.date}`}><strong>{c.name}</strong>{c.number && <span className="soft"> · {t.days.day(c.number)}</span>}<br />{c.words}</a>
                    </li>
                  ))}
                </ul>
              </section>
            )}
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
