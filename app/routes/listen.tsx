import { data } from "react-router";
import type { Route } from "./+types/listen";
import { useBookWords } from "../i18n/book.ts";
import { LanguageSwitch } from "../lab/ui.tsx";
import { requestContext } from "../context.ts";
import { Wordmark } from "../parts/wordmark.tsx";

/** Where the codes in the printed book lead. The long address is the only key, like the photos'. */
export async function loader({ params, context }: Route.LoaderArgs) {
  const { env } = context.get(requestContext);
  const known = /^[\w-]{22}$/.test(params.voice) &&
    (await env.DB.prepare("SELECT 1 AS yes FROM journal WHERE voice = ?1 UNION SELECT 1 FROM cheer WHERE voice = ?1").bind(params.voice).first());
  if (!known) throw data(null, { status: 404 });
  return { voice: params.voice };
}

export default function Listen({ loaderData }: Route.ComponentProps) {
  const t = useBookWords().listen;
  return (
    <main className="page roomy">
      <nav className="bar"><a href="/"><Wordmark /></a><LanguageSwitch /></nav>
      <header className="stack"><h1>{t.title}</h1><p className="soft">{t.about}</p></header>
      <audio controls preload="metadata" src={`/voice/${loaderData.voice}`} aria-label={t.play} style={{ width: "100%" }} />
      <a className="button quiet" href="/start">{t.own}</a>
    </main>
  );
}
