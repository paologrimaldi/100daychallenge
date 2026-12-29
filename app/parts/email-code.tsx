import { useState, type FormEvent } from "react";
import { post } from "../days/here.ts";
import { useWords } from "../i18n/index.ts";

export async function requestCode(email: string): Promise<"sent" | "tooMany" | "failed"> {
  const { ok, status } = await post("/api/auth/email-otp/send-verification-otp", { email, type: "sign-in" });
  return ok ? "sent" : status === 429 ? "tooMany" : "failed";
}

/** The last step of joining, and the whole of signing in again. */
export function CodeForm({ email, name, onIn, onChange }: { email: string; name?: string; onIn: () => Promise<void>; onChange: () => void }) {
  const { t } = useWords();
  const [code, setCode] = useState("");
  const [state, setState] = useState<"idle" | "checking" | "wrong" | "expired" | "tooMany" | "failed" | "sentAgain">("idle");

  async function enter(event?: FormEvent, typed = code) {
    event?.preventDefault();
    if (typed.length !== 6 || state === "checking") return;
    setState("checking");
    const { ok, status, data } = await post("/api/auth/sign-in/email-otp", { email, otp: typed, ...(name && { name }) });
    if (ok) return onIn().catch(() => setState("failed"));
    setCode("");
    setState(status === 0 || status >= 500 ? "failed" : data?.code === "INVALID_OTP" ? "wrong" : "expired");
  }

  return (
    <form className="stack roomy" onSubmit={enter}>
      <header className="stack">
        <h1>{t.code.title}</h1>
        <p className="soft">{t.code.hint(email)}</p>
      </header>
      <label className="field">
        <span>{t.code.label}</span>
        <input
          className="code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} autoFocus value={code}
          onChange={(e) => {
            const typed = e.target.value.replace(/\D/g, "").slice(0, 6);
            setCode(typed);
            if (typed.length === 6) enter(undefined, typed);
          }}
        />
      </label>
      <p role="status">{state !== "idle" && t.code[state]}</p>
      <button className="button" disabled={code.length !== 6 || state === "checking"}>{t.code.enter}</button>
      <div className="row">
        <button type="button" className="plain" onClick={async () => { const r = await requestCode(email); setState(r === "sent" ? "sentAgain" : r); }}>{t.code.again}</button>
        <button type="button" className="plain" onClick={onChange}>{t.code.change}</button>
      </div>
    </form>
  );
}
