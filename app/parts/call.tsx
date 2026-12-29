import { useState } from "react";
import { post } from "../days/here.ts";
import { useWords } from "../i18n/index.ts";

/** Once a day, for a friend whose flame is going out. */
export function CallButton({ slug, name, called }: { slug: string; name: string; called: boolean }) {
  const { t } = useWords();
  const [state, setState] = useState<"idle" | "busy" | "done" | "failed">(called ? "done" : "idle");
  if (state === "done") return <p className="soft" role="status">{t.call.done(name)}</p>;
  return (
    <div className="call">
      <button type="button" className="button" disabled={state === "busy"} onClick={async () => { setState("busy"); setState((await post("/api/call", { slug })).ok ? "done" : "failed"); }}>{t.call.button(name)}</button>
      <p role="alert">{state === "failed" && t.call.failed}</p>
    </div>
  );
}
