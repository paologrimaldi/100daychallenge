import { useWords } from "../i18n/index.ts";
import { Flame, LanguageSwitch } from "../lab/ui.tsx";

export default function Home() {
  const { t } = useWords();
  return (
    <main className="page">
      <nav className="bar"><span /><LanguageSwitch /></nav>
      <div style={{ width: "3rem" }}><Flame /></div>
      <h1>{t.name}</h1>
      <p>{t.home.line}</p>
      <p className="soft">{t.home.soon}</p>
    </main>
  );
}
