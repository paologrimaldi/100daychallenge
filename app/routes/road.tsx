import { useState } from "react";
import { data } from "react-router";
import type { Route } from "./+types/road";
import { follows, personOf, roadAt, zonesOf } from "../../workers/data.ts";
import { isBlocked, journalsOf, moodsOf } from "../../workers/gates.ts";
import { requestContext } from "../context.ts";
import { post } from "../days/here.ts";
import { flames, pastOf, show, standingOf } from "../days/view.ts";
import { useWords, words } from "../i18n/index.ts";
import { langOf } from "../i18n/index.ts";
import { LanguageSwitch } from "../lab/ui.tsx";
import { DaysGrid } from "../parts/days-grid.tsx";
import { SharedJournals } from "../parts/home-more.tsx";
import { BackBar } from "../parts/nav.tsx";
import { RoadView } from "../parts/road-view.tsx";
import { Wordmark } from "../parts/wordmark.tsx";

export async function loader({ params, request, context }: Route.LoaderArgs) {
  const { env, me } = context.get(requestContext);
  const now = Date.now();
  const road = await roadAt(env.DB, params.slug, now);
  if (!road || (await isBlocked(env.DB, road.person.id, me))) throw data(null, { status: 404 });
  const mine = road.person.id === me;
  return {
    moods: await moodsOf(env.DB, road, mine),
    journals: (await journalsOf(env.DB, road.journey.id)).filter((j) => j.shared && (j.words || j.voice)).map(({ first, stage, mood, words, voice }) => ({ first, stage, mood, words, voice })),
    road: show(road, zonesOf(road.person, now), now),
    mine,
    member: !!me && !!(await personOf(env.DB, me)),
    following: me ? await follows(env.DB, me, road.journey.id) : false,
    lang: langOf(request),
    origin: new URL(request.url).origin,
  };
}

export const meta: Route.MetaFunction = ({ loaderData }) => {
  if (!loaderData) return [{ name: "robots", content: "noindex" }];
  const t = words[loaderData.lang];
  const title = t.friend.title(loaderData.road.name);
  const about = loaderData.road.habit;
  return [
    { title },
    { name: "robots", content: "noindex" },
    { name: "description", content: about },
    { property: "og:title", content: title },
    { property: "og:description", content: about },
    { property: "og:image", content: `${loaderData.origin}/icons/icon-512.png` },
  ];
};

export default function FriendRoad({ loaderData }: Route.ComponentProps) {
  const { road, mine, member } = loaderData;
  const { t } = useWords();
  const s = standingOf(road);
  const day = flames(s);
  const [following, setFollowing] = useState(loaderData.following);
  const follow = async () => { if ((await post("/api/follow", { slug: road.slug, on: !following })).ok) setFollowing(!following); };
  return (
    <main>
      <section className="hero">
        <RoadView day={day} past={pastOf(s)} moods={loaderData.moods} />
        <div className="hero-top">{member ? <BackBar to={mine ? "/" : "/friends"} /> : <nav className="bar"><a href="/"><Wordmark /></a><LanguageSwitch /></nav>}</div>
        <div className="hero-words">
          <h1>{t.friend.title(road.name)}</h1>
          <p>{road.habit}</p>
          <p className="soft">{s.complete ? t.friend.arrived : day ? t.friend.onDay(day) : s.total ? t.friend.between : t.friend.notStarted}</p>
          {!member && <a className="button" href={`/start?from=${road.slug}`}>{t.friend.own}</a>}
          {member && !mine && <button type="button" className={following ? "button quiet" : "button"} aria-pressed={following} onClick={follow}>{following ? t.friend.following : t.friend.follow}</button>}
        </div>
      </section>
      <div className="page roomy">
        <SharedJournals journals={loaderData.journals} name={road.name} />
        {road.days.length ? <DaysGrid road={road} standing={s} /> : <p className="soft">{t.friend.noDays}</p>}
      </div>
    </main>
  );
}
