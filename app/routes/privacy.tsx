import { useWords } from "../i18n/index.ts";
import { LanguageSwitch } from "../lab/ui.tsx";

export default function Privacy() {
  const { t } = useWords();
  return (
    <main className="page">
      <nav className="bar"><a href="/">{t.name}</a><LanguageSwitch /></nav>
      <h1>{t.privacy.title}</h1>
      {t.privacy.parts.map(([title, text]) => <section key={title} className="stack"><h2>{title}</h2><p>{text}</p></section>)}
      <a className="plain start" href="/terms">{t.terms.title}</a>
    </main>
  );
}
