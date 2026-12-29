import { useState } from "react";
import { redirect } from "react-router";
import type { Route } from "./+types/friends";
import { followedRoads, roadOf, zonesOf } from "../../workers/data.ts";
import { requestContext } from "../context.ts";
import { flames, show, standingOf } from "../days/view.ts";
import { useWords } from "../i18n/index.ts";
import { Flame } from "../lab/ui.tsx";
import { Tabs } from "../parts/nav.tsx";

export async function loader({ context }: Route.LoaderArgs) {
  const { env, me } = context.get(requestContext);
  if (!me) throw redirect("/in");
  const now = Date.now();
  const mine = await roadOf(env.DB, me, now);
  if (!mine) throw redirect("/start");
  const roads = (await followedRoads(env.DB, me, now)).map((r) => show(r, zonesOf(r.person, now), now));
  return { slug: mine.journey.slug, habit: mine.journey.habit, roads };
}

export default function Friends({ loaderData }: Route.ComponentProps) {
  const { slug, habit, roads } = loaderData;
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
                </li>
              );
            })}
          </ul>
        )
        : <p>{t.friends.none}</p>}
      <button type="button" className="button" onClick={invite}>{t.friends.invite}</button>
      <p role="status" className="soft">{copied ? t.friends.copied : ""}</p>
    </main>
  );
}
