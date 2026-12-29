import { useEffect, useState, type FormEvent } from "react";
import { redirect, useSearchParams } from "react-router";
import type { Route } from "./+types/sign-in";
import { requestContext } from "../context.ts";
import { Wordmark } from "../parts/wordmark.tsx";
import { useWords } from "../i18n/index.ts";
import { LanguageSwitch } from "../lab/ui.tsx";
import { CodeForm, requestCode } from "../parts/email-code.tsx";

export function loader({ context }: Route.LoaderArgs) {
  if (context.get(requestContext).me) throw redirect("/");
  return null;
}

export default function SignIn() {
  const { t } = useWords();
  // Someone invited to a circle goes back to it.
  const to = useSearchParams()[0].get("to");
  const after = to && /^\/circle\/[\w-]+$/.test(to) ? to : "/";
  const [email, setEmail] = useState("");
  const [asked, setAsked] = useState(false);
  const [busy, setBusy] = useState(true);
  useEffect(() => setBusy(false), []);
  const [problem, setProblem] = useState("");

  async function ask(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem("");
    const answer = await requestCode(email.trim());
    setBusy(false);
    if (answer === "sent") setAsked(true);
    else setProblem(t.code[answer]);
  }

  return (
    <main className="page">
      <nav className="bar"><a href="/"><Wordmark /></a><LanguageSwitch /></nav>
      {asked
        ? <CodeForm email={email.trim()} onIn={async () => location.replace(after)} onChange={() => setAsked(false)} />
        : (
          <form className="stack roomy" onSubmit={ask}>
            <header className="stack"><h1>{t.code.signInTitle}</h1><p className="soft">{t.start.keepHint}</p></header>
            <label className="field">
              <span>{t.start.email}</span>
              <input type="email" required autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <p role="alert">{problem}</p>
            <button className="button" disabled={busy}>{t.start.send}</button>
          </form>
        )}
    </main>
  );
}
