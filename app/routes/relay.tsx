import { useState } from "react";
import { redirect } from "react-router";
import type { Route } from "./+types/relay";
import { roadOf } from "../../workers/data.ts";
import { relayOf } from "../../workers/gates.ts";
import { requestContext } from "../context.ts";
import { useWords } from "../i18n/index.ts";
import { Flame } from "../lab/ui.tsx";
import { handOver } from "../parts/hand-over.ts";
import { BackBar } from "../parts/nav.tsx";

export async function loader({ context }: Route.LoaderArgs) {
  const { env, me } = context.get(requestContext);
  if (!me) throw redirect("/in");
  const road = await roadOf(env.DB, me);
  if (!road) throw redirect("/start");
  return { relay: await relayOf(env.DB, me), slug: road.journey.slug, habit: road.journey.habit, complete: road.standing.complete };
}

export default function RelayPage({ loaderData: { relay, slug, habit, complete } }: Route.ComponentProps) {
  const { t } = useWords();
  const [copied, setCopied] = useState(false);
  const pass = async () => setCopied((await handOver(complete ? t.relay.passText(habit) : t.friends.inviteText(habit), `${location.origin}/r/${slug}`)) === "copied");
  return (
    <main className="page roomy">
      <BackBar to="/friends" label={t.nav.friends} />
      <header className="stack"><h1>{t.relay.title}</h1><p className="soft">{t.relay.intro}</p></header>
      <ol className="chain">
        {relay.by && <li><Flame /><p>{t.relay.litBy(relay.by)}</p></li>}
        <li className="you"><Flame /><p><strong>{t.relay.you}</strong><span>{relay.count ? t.relay.count(relay.count) : t.relay.none}</span></p></li>
        {relay.lit.map((one, i) => <li key={i} className="next"><Flame /><p><strong>{one.name}</strong>{one.more > 0 && <span className="soft">{t.relay.more(one.more)}</span>}</p></li>)}
      </ol>
      {complete && <p>{t.relay.passHint}</p>}
      <button type="button" className="button" onClick={pass}>{complete ? t.relay.pass : t.friends.invite}</button>
      <p role="status">{copied && t.friends.copied}</p>
    </main>
  );
}
