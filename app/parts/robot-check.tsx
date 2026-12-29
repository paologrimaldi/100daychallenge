import { useEffect, useRef } from "react";

// Public by design. On a development machine this is Cloudflare's always-passing test key.
const SITE_KEY = import.meta.env.DEV ? "1x00000000000000000000AA" : "0x4AAAAAAHIbWOvAU17Eu53R";
let loading: Promise<any> | null = null;
const load = () =>
  (loading ??= new Promise((done, fail) => {
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.onload = () => done((window as any).turnstile);
    script.onerror = () => { loading = null; fail(new Error("no check")); };
    document.head.appendChild(script);
  }));

/** Shows nothing unless Cloudflare is in doubt about the visitor. */
export function RobotCheck({ onPass }: { onPass: (token: string | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let id: string | undefined;
    let gone = false;
    load().then((turnstile) => {
      if (gone) return;
      id = turnstile.render(box.current, { sitekey: SITE_KEY, appearance: "interaction-only", callback: onPass, "expired-callback": () => onPass(null) });
    }, () => {});
    return () => { gone = true; if (id) (window as any).turnstile?.remove(id); };
  }, [onPass]);
  return <div ref={box} />;
}
