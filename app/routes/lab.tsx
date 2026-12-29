import { Link } from "react-router";
import { useBookWords } from "../i18n/book.ts";
import { useWords } from "../i18n/index.ts";
import { Flame, LanguageSwitch } from "../lab/ui.tsx";

export default function Lab() {
  const { t } = useWords();
  const b = useBookWords();
  const tests = [
    ["share", t.lab.share, t.lab.shareWhy],
    ["reminders", t.lab.reminders, t.lab.remindersWhy],
    ["book", t.lab.book, t.lab.bookWhy],
    ["road", t.lab.road, t.lab.roadWhy],
    ["import", b.import.title, b.import.intro],
  ];
  return (
    <main className="page">
      <nav className="bar"><span className="soft">{t.name}</span><LanguageSwitch /></nav>
      <header className="stack">
        <h1>{t.lab.title}</h1>
        <p className="soft">{t.lab.intro}</p>
      </header>
      <ol className="tests">
        {tests.map(([path, title, why]) => (
          <li key={path}>
            {/* The road page is loaded fresh, so each measurement starts clean. */}
            <Link to={`/lab/${path}`} reloadDocument={path === "road"}>
              <Flame />
              <div><h2>{title}</h2><p className="soft">{why}</p></div>
            </Link>
          </li>
        ))}
      </ol>
    </main>
  );
}
