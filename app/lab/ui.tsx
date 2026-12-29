import { useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router";
import { useWords } from "../i18n/index.ts";

export function Flame() {
  return (
    <svg viewBox="0 0 20 30" aria-hidden="true">
      <path d="M10 0C15 9 20 13 18 21C16 28 4 28 2 21C0 13 5 9 10 0Z" fill="#ff9d3c" />
      <path d="M10 12C13 17 14 19 13 23C12 26 8 26 7 23C6 19 7 17 10 12Z" fill="#fff0c4" />
    </svg>
  );
}

const LANGUAGES = [
  { code: "en", short: "EN", name: "English" },
  { code: "es", short: "ES", name: "Español" },
] as const;

/** Both languages side by side, with the one in use lit. */
export function LanguageSwitch() {
  const { lang, t } = useWords();
  const { pathname, search } = useLocation();
  const to = (code: string) => {
    const params = new URLSearchParams(search);
    params.set("lang", code);
    return `${pathname}?${params}`;
  };
  return (
    <span className="languages" role="group" aria-label={t.language}>
      {LANGUAGES.map(({ code, short, name }) => (
        // A full page load, so the document language and saved choice change together.
        <a key={code} href={to(code)} lang={code} aria-label={name} aria-current={code === lang ? "true" : undefined}>
          {short}
        </a>
      ))}
    </span>
  );
}

export function LabBar() {
  const { t } = useWords();
  return (
    <nav className="bar">
      <Link to="/lab">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M15 4L7 12L15 20" />
        </svg>
        {t.lab.back}
      </Link>
      <LanguageSwitch />
    </nav>
  );
}

export function LabPage({ title, why, children }: { title: string; why: string; children: ReactNode }) {
  return (
    <main className="page">
      <LabBar />
      <header className="stack">
        <h1>{title}</h1>
        <p className="soft">{why}</p>
      </header>
      {children}
    </main>
  );
}

/** Facts to paste back into the project, so a test on a phone leaves a record. */
export function Report({ facts }: { facts: Record<string, unknown> }) {
  const { t } = useWords();
  const [copied, setCopied] = useState(false);
  const text = Object.entries(facts)
    .filter(([, value]) => value !== undefined && value !== "")
    .map(([name, value]) => `${name}: ${value === true ? t.lab.yes : value === false ? t.lab.no : value}`)
    .join("\n");
  return (
    <details>
      <summary>{t.lab.details}</summary>
      <div className="stack">
        <pre className="report">{text}</pre>
        <button
          type="button"
          className="button quiet"
          onClick={() => navigator.clipboard?.writeText(text).then(() => setCopied(true), () => {})}
        >
          {copied ? t.lab.copied : t.lab.copy}
        </button>
      </div>
    </details>
  );
}
