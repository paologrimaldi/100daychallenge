import { useState } from "react";
import { data } from "react-router";
import type { Route } from "./+types/day";
import { cheersOf, personOf, roadAt } from "../../workers/data.ts";
import { isBlocked } from "../../workers/gates.ts";
import { requestContext } from "../context.ts";
import { numberOf } from "../days/rules.ts";
import { langOf, useWords, words } from "../i18n/index.ts";
import { Flame } from "../lab/ui.tsx";
import { CheerForm, CheerList, ReportPage } from "../parts/cheers.tsx";
import { FixLine } from "../parts/fix-line.tsx";
import { BackBar } from "../parts/nav.tsx";
import { ShareDay } from "../parts/share-day.tsx";

export async function loader({ params, request, context }: Route.LoaderArgs) {
  const { env, me } = context.get(requestContext);
  const road = await roadAt(env.DB, params.slug);
  const day = road?.days.find((d) => d.date === params.date);
  if (!road || !day || (await isBlocked(env.DB, road.person.id, me))) throw data(null, { status: 404 });
  const { line, photo, late, date } = day;
  const { attempt, number } = numberOf(date, road.standing.attempts)!;
  return {
    slug: road.journey.slug, name: road.person.name, habit: road.journey.habit,
    day: { line, photo, late: !!late, date }, number,
    before: road.days.filter((d) => d.date < attempt.first).length,
    // The arrival picture is made of the whole road.
    road: number === 100 ? attempt.days.map((date) => road.days.find((d) => d.date === date)?.photo ?? null) : [],
    // Visitors do not need to know who has an account.
    cheers: (await cheersOf(env.DB, road.journey.id, date)).map((c) => (road.person.id === me ? c : { ...c, known: 0 })),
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
          ? <CheerList cheers={cheers} mine={d.mine} onGone={(id) => setCheers((old) => old.filter((c) => c.id !== id))} />
          : d.mine && <p className="soft">{t.cheer.none}</p>}
        {!d.mine && <CheerForm slug={d.slug} day={d.day.date} myName={d.myName} onSent={(c) => setCheers((old) => [...old, c])} />}
      </section>
      {!d.mine && !d.myName && <a className="button quiet" href={`/start?from=${d.slug}`}>{t.friend.own}</a>}
      {!d.mine && <ReportPage slug={d.slug} day={d.day.date} />}
    </main>
  );
}
