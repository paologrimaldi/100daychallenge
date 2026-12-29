import { useRef, useState } from "react";
import { data, useRevalidator } from "react-router";
import type { Route } from "./+types/circle";
import { roadOf } from "../../workers/data.ts";
import { circleBy, seeCircle, type State } from "../../workers/gates.ts";
import { requestContext } from "../context.ts";
import { post } from "../days/here.ts";
import { langOf, useWords, words } from "../i18n/index.ts";
import type { Words } from "../i18n/en.ts";
import { LanguageSwitch } from "../lab/ui.tsx";
import { CallButton } from "../parts/call.tsx";
import { Campfire } from "../parts/campfire.tsx";
import { handOver } from "../parts/hand-over.ts";
import { BackBar } from "../parts/nav.tsx";
import { Wordmark } from "../parts/wordmark.tsx";

export async function loader({ params, request, context }: Route.LoaderArgs) {
  const { env, me } = context.get(requestContext);
  const circle = await circleBy(env.DB, params.slug);
  if (!circle) throw data(null, { status: 404 });
  return { circle: await seeCircle(env.DB, circle, me), walking: !!me && !!(await roadOf(env.DB, me)), lang: langOf(request), origin: new URL(request.url).origin };
}

export const meta: Route.MetaFunction = ({ loaderData: d }) => {
  if (!d) return [{ name: "robots", content: "noindex" }];
  const t = words[d.lang].circle;
  return [
    { title: d.circle.name },
    { name: "robots", content: "noindex" },
    { property: "og:title", content: t.joinTitle(d.circle.name) },
    { property: "og:description", content: t.intro },
    { property: "og:image", content: `${d.origin}/icons/icon-512.png` },
  ];
};

export const stateWords = (t: Words, state: State) =>
  ({ arrived: t.friend.arrived, risk: t.friends.risk, lit: t.friends.lit, notYet: t.friends.notYet, again: t.friends.again, notStarted: t.friend.notStarted })[state];

export default function CirclePage({ loaderData: { circle, walking } }: Route.ComponentProps) {
  const { t } = useWords();
  const { revalidate } = useRevalidator();
  const [said, setSaid] = useState("");
  const ask = useRef<HTMLDialogElement>(null);
  const { people, inside } = circle;
  const full = people.length >= 12;
  const lit = people.filter((p) => p.lit).length;

  async function act(path: string, body: object, then: (data: any) => void) {
    const { ok, data } = await post(path, { slug: circle.slug, ...body });
    if (ok) then(data);
    else setSaid(data?.why === "full" ? t.circle.full : data?.why === "too-many" ? t.circle.tooMany : t.circle.failed);
  }
  const invite = async () => setSaid((await handOver(t.circle.inviteText(circle.name), `${location.origin}/circle/${circle.slug}`)) === "copied" ? t.circle.copied : "");

  if (!inside)
    return (
      <main className="page roomy">
        <nav className="bar"><a href="/"><Wordmark /></a><LanguageSwitch /></nav>
        <Campfire lit={people.map(() => true)} />
        <header className="stack">
          <h1 className="numbered">{t.circle.joinTitle(circle.name)}</h1>
          <p>{t.circle.with(people.map((p) => p.name).join(", "))}</p>
          <p className="soft">{t.circle.intro}</p>
        </header>
        {full ? <p>{t.circle.full}</p> : (
          <div className="stack">
            {walking
              ? <button type="button" className="button" onClick={() => act("/api/circle/join", {}, () => revalidate())}>{t.circle.join}</button>
              : <a className="button numbered" href={`/start?circle=${circle.slug}`}>{t.circle.joinNew}</a>}
            <p className="soft">{t.circle.joinHint}</p>
            {!walking && <a className="plain" href={`/in?to=/circle/${circle.slug}`}>{t.home.haveAccount}</a>}
          </div>
        )}
        <p role="status">{said}</p>
      </main>
    );

  return (
    <main className="page roomy">
      <BackBar to="/friends" label={t.nav.friends} />
      <header className="stack">
        <h1 className="numbered">{circle.name}</h1>
        <Campfire lit={people.map((p) => p.lit)} />
        <p className="total">{t.circle.together(circle.total)}</p>
        <p className="soft center">{t.circle.litToday(lit, people.length)}</p>
      </header>
      {people.length < 3 && <p>{t.circle.needMore(3 - people.length)}</p>}
      {full ? <p className="soft">{t.circle.full}</p> : <button type="button" className={people.length < 3 ? "button" : "button quiet"} onClick={invite}>{t.circle.invite}</button>}
      <p role="status">{said}</p>
      <ul className="lines">
        {people.map((p, i) => (
          <li key={i} data-risk={p.road?.state === "risk" || undefined}>
            <span>
              <strong>{p.road ? <a href={p.me ? "/" : `/r/${p.road.slug}`}>{p.me ? t.circle.you : p.name}</a> : p.name}</strong>
              {p.road && <><span className="soft">{p.road.habit}</span><span>{stateWords(t, p.road.state)}</span></>}
            </span>
            {p.road?.state === "risk" && !p.me && <CallButton slug={p.road.slug} name={p.name} called={p.road.called} />}
            {circle.mine && !p.me && <button type="button" className="plain" aria-label={t.circle.removeOf(p.name)} onClick={() => act("/api/circle/remove", { id: p.id }, () => revalidate())}>{t.circle.remove}</button>}
          </li>
        ))}
      </ul>
      <div className="row">
        {circle.mine && <button type="button" className="plain" onClick={() => act("/api/circle/address", {}, (d) => location.replace(`/circle/${d.slug}`))}>{t.circle.newLink}</button>}
        <button type="button" className="plain" onClick={() => ask.current?.showModal()}>{t.circle.leave}</button>
      </div>
      <dialog ref={ask} aria-labelledby="ask">
        <div className="stack">
          <h2 id="ask">{t.circle.leaveAsk}</h2>
          <p>{t.circle.leaveText}</p>
          <button type="button" className="button" onClick={() => ask.current?.close()}>{t.circle.leaveNo}</button>
          <button type="button" className="button quiet" onClick={() => { ask.current?.close(); act("/api/circle/leave", {}, () => location.replace("/friends")); }}>{t.circle.leaveYes}</button>
        </div>
      </dialog>
    </main>
  );
}
