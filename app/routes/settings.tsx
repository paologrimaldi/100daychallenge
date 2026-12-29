import { useEffect, useRef, useState } from "react";
import { redirect } from "react-router";
import type { Route } from "./+types/settings";
import { roadOf } from "../../workers/data.ts";
import { requestContext } from "../context.ts";
import { post } from "../days/here.ts";
import { forgetEverything } from "../days/outbox.ts";
import { useBookWords } from "../i18n/book.ts";
import { useWords } from "../i18n/index.ts";
import { LanguageSwitch } from "../lab/ui.tsx";
import { Tabs } from "../parts/nav.tsx";
import { Reminder } from "../parts/reminder.tsx";

export async function loader({ context }: Route.LoaderArgs) {
  const { env, me } = context.get(requestContext);
  if (!me) throw redirect("/in");
  const road = await roadOf(env.DB, me);
  if (!road) throw redirect("/start");
  return { slug: road.journey.slug, time: road.person.remind_at, lang: road.person.lang };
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
      <Reminder time={loaderData.time} />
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
      <section className="stack">
        <h2>{b.title}</h2>
        <p className="soft">{b.text}</p>
        <a className="button quiet" href="/api/everything" download>{b.get}</a>
      </section>
      <section className="stack">
        <h2>{t.settings.account}</h2>
        <button type="button" className="button quiet" onClick={() => leave("/api/auth/sign-out")}>{t.settings.out}</button>
        <button type="button" className="plain" onClick={() => ask.current?.showModal()}>{t.settings.leave}</button>
        <a className="plain" href="/privacy">{t.settings.privacy}</a>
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
