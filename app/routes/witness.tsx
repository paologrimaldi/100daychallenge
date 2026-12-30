import { useEffect, useState, type FormEvent } from "react";
import { data } from "react-router";
import type { Route } from "./+types/witness";
import { witnessAt } from "../../workers/gates.ts";
import { requestContext } from "../context.ts";
import { post } from "../days/here.ts";
import { langOf, useWords, words } from "../i18n/index.ts";
import { LanguageSwitch } from "../lab/ui.tsx";
import { Wordmark } from "../parts/wordmark.tsx";

export async function loader({ params, request, context }: Route.LoaderArgs) {
  const found = await witnessAt(context.get(requestContext).env.DB, params.token);
  if (!found) throw data(null, { status: 404 });
  const { witness, journey, person } = found;
  return {
    token: params.token, lang: langOf(request),
    witness: { name: witness.name, words: witness.words, signed: !!witness.signed_at },
    name: person.name, habit: journey.habit, reason: journey.reason, moment: journey.moment, minimum: journey.minimum, slug: journey.slug,
  };
}

export const meta: Route.MetaFunction = ({ loaderData: d }) => [
  { title: d ? words[d.lang].witness.pageTitle(d.name) : "" },
  { name: "robots", content: "noindex" },
  // The private link must not travel on to other sites.
  { name: "referrer", content: "same-origin" },
];

export default function WitnessPage({ loaderData: d }: Route.ComponentProps) {
  const { t } = useWords();
  const [name, setName] = useState(d.witness.name);
  const [said, setSaid] = useState(d.witness.words);
  const [signed, setSigned] = useState(d.witness.signed);
  const [state, setState] = useState<"" | "done" | "failed">("");
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);

  async function sign(event: FormEvent) {
    event.preventDefault();
    const { ok } = await post("/api/sign", { token: d.token, name, words: said });
    setState(ok ? "done" : "failed");
    if (ok) setSigned(true);
  }

  const facts = [[t.witness.why, d.reason], [t.witness.when, d.moment], [t.witness.least, d.minimum]].filter(([, value]) => value);
  return (
    <main className="page wide-gaps">
      <nav className="bar"><a href="/"><Wordmark /></a><LanguageSwitch /></nav>
      <section className="stack">
        <p>{t.witness.asked(d.witness.name, d.name)}</p>
        <h1>{t.witness.pageTitle(d.name)}</h1>
        <p className="pledge">{t.oath.promise(d.habit)}</p>
        {facts.length > 0 && <dl className="facts">{facts.map(([term, value]) => <div key={term}><dt>{term}</dt><dd>{value}</dd></div>)}</dl>}
        <a className="button quiet" href={`/r/${d.slug}`}>{t.witness.road(d.name)}</a>
      </section>
      <form className="stack roomy" onSubmit={sign}>
        <header className="stack"><h2>{t.witness.sign}</h2><p className="soft">{t.witness.signHint}</p></header>
        <label className="field"><span>{t.witness.words}</span><textarea rows={3} readOnly={!ready} required maxLength={280} value={said} placeholder={t.witness.wordsSample} onChange={(e) => setSaid(e.target.value)} /></label>
        <label className="field"><span>{t.witness.yourName}</span><input className="signature" type="text" readOnly={!ready} required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <p role="status">{state && t.witness[state]}</p>
        <button className={signed ? "button quiet" : "button"} disabled={!said.trim() || !name.trim()}>{signed ? t.witness.change : t.witness.save}</button>
      </form>
      <a className="button quiet" href={`/start?from=${d.slug}`}>{t.friend.own}</a>
    </main>
  );
}
