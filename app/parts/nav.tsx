import type { ReactNode } from "react";
import { useBookWords } from "../i18n/book.ts";
import { useWords } from "../i18n/index.ts";

/** Full page loads on purpose: the saved copies of these pages open without a connection. */
export function Tabs({ here }: { here: "home" | "friends" | "book" | "settings" }) {
  const { t } = useWords();
  const names = { ...t.nav, book: useBookWords().tab };
  const tabs = [["home", "/"], ["friends", "/friends"], ["book", "/book"], ["settings", "/settings"]] as const;
  return (
    <nav className="tabs" aria-label={t.nav.main}>
      {tabs.map(([key, to]) => (
        <a key={key} href={to} aria-current={key === here ? "page" : undefined}>{names[key]}</a>
      ))}
    </nav>
  );
}

export function BackBar({ to, label, children }: { to: string; label?: string; children?: ReactNode }) {
  const { t } = useWords();
  return (
    <nav className="bar">
      <a href={to}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M15 4L7 12L15 20" /></svg>
        {label ?? t.nav.back}
      </a>
      {children}
    </nav>
  );
}
