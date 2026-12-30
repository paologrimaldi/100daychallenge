import { useEffect, useRef, useState } from "react";
import { redirect } from "react-router";
import type { Route } from "./+types/settings";
import { roadOf } from "../../workers/data.ts";
import { blockedBy } from "../../workers/gates.ts";
import { requestContext } from "../context.ts";
import { post } from "../days/here.ts";
import { forgetEverything } from "../days/outbox.ts";
import { useBookWords } from "../i18n/book.ts";
import { useWords } from "../i18n/index.ts";
import { LanguageSwitch } from "../lab/ui.tsx";
import { InstallGuide } from "../parts/install.tsx";
import { Tabs } from "../parts/nav.tsx";
import { Reminder } from "../parts/reminder.tsx";

export async function loader({ context }: Route.LoaderArgs) {
  const { env, me } = context.get(requestContext);
  if (!me) throw redirect("/in");
  const road = await roadOf(env.DB, me);
  if (!road) throw redirect("/start");
  return { slug: road.journey.slug, time: road.person.remind_at, lang: road.person.lang, mail: !!road.person.mail_warning, blocked: await blockedBy(env.DB, me) };
}

export default function Settings({ loaderData }: Route.ComponentProps) {
  const { t, lang } = useWords();
  const b = useBookWords().everything;
  const [slug, setSlug] = useState(loaderData.slug);
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const ask = useRef<HTMLDialogElement>(null);
  // Reminders are written on the server, so it has to know the language too.
  useEffect(() => { if (lang !== loaderData.lang) post("/api/here", { lang }); }, [lang, loaderData.lang]);

  async function leave(path: string) {
    ask.current?.close();
    const { ok } = await post(path, {});
    if (!ok) return setFailed(true);
    await forgetEverything();
    if (path === "/api/leave") await post("/api/auth/sign-out", {});
    location.replace("/");
  }

  return (
    <main className="page roomy">
      <Tabs here="settings" />
      <h1>{t.settings.title}</h1>
      <section className="between"><h2>{t.language}</h2><LanguageSwitch /></section>
      <InstallGuide always />
      <Reminder time={loaderData.time} />
      <LateMail on={loaderData.mail} />
      <section className="stack"><h2>{t.oath.title}</h2><a className="button quiet" href="/oath">{t.oath.link}</a></section>
      <section className="stack">
        <h2>{t.settings.linkTitle}</h2>
        <p className="soft">{t.settings.linkText}</p>
        <button type="button" className="button quiet" onClick={() => navigator.clipboard?.writeText(`${location.origin}/r/${slug}`).then(() => setCopied(true), () => setFailed(true))}>
          {copied ? t.settings.copied : t.settings.copy}
        </button>
        <button type="button" className="plain" onClick={async () => { const { ok, data } = await post("/api/address", {}); if (ok) { setSlug(data.slug); setCopied(false); } else setFailed(true); }}>
          {t.settings.replace}
        </button>
      </section>
      <Blocked first={loaderData.blocked} />
      <section className="stack">
        <h2>{b.title}</h2>
        <p className="soft">{b.text}</p>
        <a className="button quiet" href="/api/everything" download>{b.get}</a>
      </section>
      <section className="stack">
        <h2>{t.settings.account}</h2>
        <button type="button" className="button quiet" onClick={() => leave("/api/auth/sign-out")}>{t.settings.out}</button>
        <button type="button" className="plain" onClick={() => ask.current?.showModal()}>{t.settings.leave}</button>
        <div className="row"><a className="plain" href="/privacy">{t.settings.privacy}</a><a className="plain" href="/terms">{t.terms.link}</a></div>
      </section>
      <p role="alert">{failed ? t.settings.failed : ""}</p>
      <dialog ref={ask} aria-labelledby="ask">
        <div className="stack">
          <h2 id="ask">{t.settings.leaveAsk}</h2>
          <p>{t.settings.leaveText}</p>
          <button type="button" className="button" onClick={() => ask.current?.close()}>{t.settings.leaveNo}</button>
          <button type="button" className="button quiet" onClick={() => leave("/api/leave")}>{t.settings.leaveYes}</button>
        </div>
      </dialog>
    </main>
  );
}

function LateMail({ on: before }: { on: boolean }) {
  const { t } = useWords();
  const [on, setOn] = useState(before);
  const [failed, setFailed] = useState(false);
  async function change(next: boolean) {
    setOn(next);
    const { ok } = await post("/api/mail-warning", { on: next });
    setFailed(!ok);
    if (!ok) setOn(!next);
  }
  return (
    <section className="stack">
      <h2>{t.lateMail.title}</h2>
      <label className="switch">
        <input type="checkbox" checked={on} onChange={(e) => change(e.target.checked)} />
        <span>{t.lateMail.label}<span className="soft">{t.lateMail.hint}</span></span>
      </label>
      <p role="alert">{failed && t.lateMail.failed}</p>
    </section>
  );
}

function Blocked({ first }: { first: { id: string; name: string }[] }) {
  const { t } = useWords();
  const [list, setList] = useState(first);
  if (!list.length) return null;
  const unblock = async (id: string) => { if ((await post("/api/unblock", { id })).ok) setList((old) => old.filter((p) => p.id !== id)); };
  return (
    <section className="stack">
      <h2>{t.safety.blocked}</h2>
      <ul className="lines">
        {list.map((p) => <li key={p.id}><span>{p.name}</span><button type="button" className="plain" aria-label={t.safety.unblockOf(p.name)} onClick={() => unblock(p.id)}>{t.safety.unblock}</button></li>)}
      </ul>
    </section>
  );
}
