import { useEffect, useState, type FormEvent } from "react";
import type { Route } from "./+types/start";
import { redirect } from "react-router";
import { personOf, roadAt, roadOf } from "../../workers/data.ts";
import { circleBy, isBlocked } from "../../workers/gates.ts";
import { requestContext } from "../context.ts";
import { post, zoneHere } from "../days/here.ts";
import { dropDraft, keepDay, keepDraft, readDraft, send, type Draft } from "../days/outbox.ts";
import { dayAt } from "../days/rules.ts";
import { Wordmark } from "../parts/wordmark.tsx";
import { useWords } from "../i18n/index.ts";
import { LanguageSwitch } from "../lab/ui.tsx";
import { CodeForm, requestCode } from "../parts/email-code.tsx";
import { PhotoAndLine } from "../parts/photo-line.tsx";

export async function loader({ request, context }: Route.LoaderArgs) {
  const { env, me } = context.get(requestContext);
  const mine = me ? await roadOf(env.DB, me) : null;
  const asked = new URL(request.url).searchParams;
  const invited = asked.get("circle");
  const circle = invited ? await circleBy(env.DB, invited) : null;
  if (mine && !mine.standing.complete) throw redirect(circle ? `/circle/${circle.slug}` : "/");
  const from = asked.get("from");
  const found = from ? await roadAt(env.DB, from) : null;
  const inviter = found && !(await isBlocked(env.DB, found.person.id, me)) ? found : null;
  return {
    from: inviter ? inviter.journey.slug : null,
    inviter: inviter?.person.name ?? null,
    passed: !!inviter?.standing.complete,
    circle: circle && { slug: circle.slug, name: circle.name },
    known: !!me && !!(await personOf(env.DB, me)),
    signedIn: !!me,
  };
}

const EMPTY: Draft = { habit: "", from: null, line: "", photos: null, name: "", email: "", madeAt: 0, step: 0 };

/** Habit, first day, email, code. Everything stays on the phone until the code is right. */
export default function Start({ loaderData }: Route.ComponentProps) {
  const { from, inviter, passed, known, signedIn } = loaderData;
  const circle = loaderData.circle?.slug ?? null;
  const { t, lang } = useWords();
  const [draft, setDraft] = useState<Draft>({ ...EMPTY, from, circle });
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const change = (part: Partial<Draft>) => setDraft((old) => ({ ...old, ...part }));

  // Someone who leaves to read the code comes back to where they were.
  useEffect(() => {
    readDraft().then((saved) => { if (saved) setDraft({ ...saved, from: from ?? saved.from, circle: circle ?? saved.circle }); setReady(true); });
  }, [from, circle]);
  useEffect(() => { if (ready) keepDraft(draft); }, [draft, ready]);

  const step = (event: FormEvent, next: number) => { event.preventDefault(); setProblem(""); change({ step: next }); scrollTo(0, 0); };

  async function finish() {
    setBusy(true);
    setProblem("");
    const made = await post("/api/journey", { habit: draft.habit, name: draft.name, zone: zoneHere(), lang, from: draft.from, circle: draft.circle });
    if (!made.ok) { setBusy(false); setProblem(t.code.failed); return; }
    let to = "/";
    if (draft.photos || draft.line.trim()) {
      const day = dayAt(draft.madeAt, zoneHere());
      const entry = { day, line: draft.line, photos: draft.photos, madeAt: draft.madeAt };
      await keepDay(entry).catch(() => {});
      await send(entry);
      to = `/?lit=${day}`;
    }
    await dropDraft();
    location.replace(to);
  }

  async function askForCode(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem("");
    const answer = await requestCode(draft.email.trim());
    setBusy(false);
    if (answer === "sent") change({ step: 3, email: draft.email.trim() });
    else setProblem(t.code[answer]);
  }

  const afterDay = (event: FormEvent, madeAt: number, dropped: boolean) => {
    event.preventDefault();
    change({ madeAt, ...(dropped && { photos: null, line: "" }), step: signedIn && known ? 1 : 2 });
  };
  const goOn = signedIn && known;

  return (
    <main className="page">
      <nav className="bar">
        {draft.step > 0
          ? <button type="button" className="plain" onClick={() => change({ step: Math.max(0, draft.step - 1) })}>{t.nav.back}</button>
          : <a href="/"><Wordmark /></a>}
        <LanguageSwitch />
      </nav>

      {draft.step === 0 && (
        <form className="stack roomy" onSubmit={(e) => step(e, 1)}>
          {inviter && <p>{passed && <strong>{t.relay.passedBy(inviter)} </strong>}{t.start.invitedBy(inviter)}</p>}
          {loaderData.circle && <p>{t.circle.invited(loaderData.circle.name)}</p>}
          <header className="stack"><h1>{t.start.habitTitle}</h1><p className="soft">{t.start.habitHint}</p></header>
          <label className="field">
            <span>{t.start.habitLabel}</span>
            <input type="text" required maxLength={80} value={draft.habit} placeholder={t.start.habitSample} onChange={(e) => change({ habit: e.target.value })} />
          </label>
          <div className="chips">
            {t.start.ideas.map((idea) => <button key={idea} type="button" onClick={() => change({ habit: idea })}>{idea}</button>)}
          </div>
          <button className="button" disabled={!ready || !draft.habit.trim()}>{t.start.next}</button>
        </form>
      )}

      {draft.step === 1 && (
        <form className="stack roomy" onSubmit={(e) => { afterDay(e, Date.now(), false); if (goOn) finish(); }}>
          <header className="stack"><h1>{t.start.dayTitle}</h1><p className="soft">{t.start.dayHint}</p></header>
          <PhotoAndLine photos={draft.photos} line={draft.line} onPhotos={(photos) => change({ photos })} onLine={(line) => change({ line })} onBusy={setBusy} />
          <p role="alert">{problem}</p>
          <button className="button" disabled={busy || (!draft.photos && !draft.line.trim())}>{t.start.next}</button>
          {!goOn && <button type="button" className="plain" onClick={(e) => afterDay(e, 0, true)}>{t.start.later}</button>}
        </form>
      )}

      {draft.step === 2 && (
        <form className="stack roomy" onSubmit={signedIn ? (e) => { e.preventDefault(); finish(); } : askForCode}>
          <header className="stack"><h1>{t.start.keepTitle}</h1>{!signedIn && <p className="soft">{t.start.keepHint}</p>}</header>
          <label className="field">
            <span>{t.start.name}</span>
            <input type="text" required maxLength={40} autoComplete="given-name" value={draft.name} onChange={(e) => change({ name: e.target.value })} />
          </label>
          {!signedIn && (
            <label className="field">
              <span>{t.start.email}</span>
              <input type="email" required autoComplete="email" inputMode="email" value={draft.email} onChange={(e) => change({ email: e.target.value })} />
            </label>
          )}
          <p role="alert">{problem}</p>
          <button className="button" disabled={busy || !draft.name.trim()}>{busy ? t.start.sending : signedIn ? t.start.next : t.start.send}</button>
          <p className="soft center">{t.terms.agree} <a href="/terms">{t.terms.agreeLink}</a>.</p>
          <a className="plain" href="/privacy">{t.start.privacy}</a>
        </form>
      )}

      {draft.step === 3 && (
        <>
          <CodeForm email={draft.email} name={draft.name} onIn={finish} onChange={() => change({ step: 2 })} />
          {problem && <><p role="alert">{problem}</p><button type="button" className="button quiet" onClick={finish}>{t.start.next}</button></>}
        </>
      )}
    </main>
  );
}
