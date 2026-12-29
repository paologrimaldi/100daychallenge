import type { Lang } from "../i18n/index.ts";
import { bookWords } from "../i18n/book.ts";
import { borderSvg, dayFlower, emblem } from "./border.ts";
import { codeSvg } from "./code.ts";
import { PAPER, type BookCheer, type BookDay, type Contents, type Paper } from "./contents.ts";
import { flowScript } from "./flow.ts";
import { mapSvg, weather } from "./map.ts";
import { esc } from "./safe.ts";

/**
 * The book: one web page designed for print. The preview in the app and the
 * PDF are this same page, so what someone sees is what comes out.
 */
export type Printing = {
  paper: Paper; lang: Lang; preview: boolean;
  /** Where the app lives, for the codes that play recordings. */
  origin: string;
  /** Lets this page's own script run, and no other. */
  nonce: string;
  photo?: (id: string, size: "print" | "screen") => string;
};

/** Splits off the letter for the painted square, keeping an opening ¿ or “ in the text before it. */
export function initialOf(words: string): { before: string; letter: string; rest: string } | null {
  const found = words.trim().match(/^([^\p{L}\p{N}]*)([\p{L}\p{N}]\p{M}*)([^]*)$/u);
  return found && { before: found[1], letter: found[2].toLocaleUpperCase(), rest: found[3] };
}

const paragraphs = (words: string) => words.split(/\n+/).map((p) => p.trim()).filter(Boolean);
const plain = (words: string) => paragraphs(words).map((p) => `<p>${esc(p)}</p>`).join("");

/** Notes beside the photo stay short; longer ones and the rest go to the end of the stage. */
const BESIDE = { notes: 3, letters: 420, each: 200 };
export function besideAndAfter(cheers: BookCheer[]): { beside: BookCheer[]; after: BookCheer[] } {
  const beside: BookCheer[] = [], after: BookCheer[] = [];
  let letters = 0;
  for (const cheer of cheers) {
    // A code takes about as much room as this many letters.
    const size = cheer.words.length + (cheer.voice ? 130 : 0);
    if (beside.length < BESIDE.notes && cheer.words.length <= BESIDE.each && letters + size <= BESIDE.letters) { beside.push(cheer); letters += size; }
    else after.push(cheer);
  }
  return { beside, after };
}

export function renderBook(c: Contents, p: Printing): string {
  const t = bookWords[p.lang].print;
  const { w, h, css } = PAPER[p.paper];
  const border = borderSvg(w, h);
  const photo = p.photo ?? ((id, size) => `/photo/${id}/${size}.jpg`);
  const date = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString(p.lang, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const picture = (id: string) => `<img src="${photo(id, p.preview ? "screen" : "print")}" alt=""${p.preview ? ' loading="lazy"' : ""}>`;
  const code = (voice: string) => codeSvg(`${p.origin}/listen/${voice}`, t.listenLabel);
  const framed = new Set(["cover", "chapter", "arrival"]);
  const page = (kind: string, inner: string, { id = "", more = "" } = {}) =>
    `<section class="page ${kind}"${id && ` id="${id}"`}${more && ` data-more="${esc(more)}"`}>${framed.has(kind.split(" ")[0]) ? border : ""}${inner}</section>`;

  const journal = (words: string, color: string) => paragraphs(words).map((part, i) => {
    const first = i ? null : initialOf(part);
    return first
      ? `<p><span class="initial ${color}">${first.before && `<small>${esc(first.before)}</small>`}${esc(first.letter)}</span>${esc(first.rest)}</p>`
      : `<p>${esc(part)}</p>`;
  }).join("");

  const note = (cheer: BookCheer) =>
    `<div class="cheer"><p>${cheer.voice ? code(cheer.voice) : ""}<b>${esc(cheer.name)}</b> ${cheer.words ? esc(cheer.words) : t.sentVoice}</p></div>`;

  const byNumber = new Map(c.days.map((d) => [d.number, d]));
  const latest = Math.max(0, ...byNumber.keys());

  const dayPage = (n: number, d: BookDay | undefined) => {
    const head = `<header><h3>${t.day(n)}</h3>${d ? `<p class="date">${date(d.date)}</p>` : ""}</header>${dayFlower(n)}`;
    const id = `day-${n}`;
    if (!d) return page("day empty", `${head}<div class="hole"><p>${p.preview ? t.waiting : ""}</p></div>`, { id });
    const { beside } = besideAndAfter(d.cheers);
    const margin = beside.length ? `<aside>${beside.map(note).join("")}</aside>` : "";
    const late = d.late ? `<p class="note">${t.late}</p>` : "";
    if (!d.photo) return page("day words", `${head}<div class="spread"><div class="quote"><p>${esc(d.line)}</p></div>${margin}</div>${late}`, { id });
    return page("day", `${head}<div class="spread"><div class="frame">${picture(d.photo)}</div>${margin}</div>${d.line ? `<p class="caption">${esc(d.line)}</p>` : ""}${late}`, { id });
  };

  const pages = [page("cover", `${emblem}<h1>${t.title}</h1><p class="sub">${esc(c.habit)}</p><p class="sub small">${esc(t.by(c.name))}</p>`, { id: "cover" })];

  const oath = [
    `<p class="vow">${esc(c.habit)}</p><p class="note">${t.every}</p>`,
    c.moment && `<h4>${t.when}</h4>${plain(c.moment)}`,
    c.reason && `<h4>${t.why}</h4>${plain(c.reason)}`,
    c.minimum && `<h4>${t.least}</h4>${plain(c.minimum)}`,
    c.witnesses.length > 0 && `<h4>${t.heard}</h4><p>${c.witnesses.map((x) => esc(x.name)).join(", ")}</p>`,
  ].filter(Boolean).join("");
  pages.push(page("text", `<header><h2>${t.oath}</h2>${c.first ? `<p class="sub small">${t.oathDay(date(c.first))}</p>` : ""}</header><div class="flow" data-flow>${oath}</div>`, { id: "oath", more: t.goesOn(t.oath) }));

  if (c.earlierTries) {
    const tries = c.earlier.map((e) => `<div class="try">
      <h4>${t.try(e.number)} <span>${t.tryDays(e.days)}</span></h4><p class="note">${t.fromTo(date(e.first), date(e.last))}</p>
      ${e.words && `<p class="excerpt">${esc(e.words)}</p>`}${e.photos.length ? `<div class="strip">${e.photos.map(picture).join("")}</div>` : ""}</div>`).join("");
    pages.push(page("text", `<header><h2>${t.before}</h2></header><p>${t.beforeText(c.earlierTries, c.earlierDays)}</p><div class="flow" data-flow>${tries}</div>`, { id: "before", more: t.goesOn(t.before) }));
  }

  const moods = Array.from({ length: 10 }, (_, i) => c.chapters[i + 1]?.mood ?? null);
  const legend = (["hard", "steady", "strong"] as const).filter((m) => moods.includes(m))
    .map((m) => `<span><svg viewBox="-40 -40 80 80" aria-hidden="true">${weather[m]}</svg>${t.mood[m]}</span>`).join("");
  pages.push(page("atlas", `<header><h2>${t.mapTitle}</h2><p class="sub small">${t.mapSub}</p></header>
    ${mapSvg(new Set(byNumber.keys()), moods, { start: t.mapStart, end: t.mapEnd, stage: t.stage })}<div class="legend">${legend}</div>`, { id: "map" }));

  for (let s = 1; s <= 10; s++) {
    const last = s * 10, chapter = c.chapters[s];
    const mood = chapter?.mood ? `<span class="mood"><svg viewBox="-40 -40 80 80" aria-hidden="true">${weather[chapter.mood]}</svg>${t.mood[chapter.mood]}</span>` : "";
    const written = chapter?.words.trim();
    const waits = p.preview && !c.complete && !written && !chapter?.voice ? `<p class="note waits">${t.journalWaits}</p>` : "";
    pages.push(page("chapter",
      `<header><h2>${t.stage(s)}</h2><p class="sub">${t.days(last - 9, last)}</p>${mood}</header>
      ${written ? `<p class="note said">${t.said(last)}</p><div class="flow" data-flow>${journal(written, s % 2 ? "red" : "blue")}</div>` : waits}
      ${chapter?.voice ? `<p class="listen">${code(chapter.voice)}<span>${t.listen}</span></p>` : ""}`,
      { id: `stage-${s}`, more: t.more(s) }));
    const after: string[] = [];
    for (let n = last - 9; n <= last; n++) {
      const d = byNumber.get(n);
      pages.push(dayPage(n, d));
      if (d) after.push(...besideAndAfter(d.cheers).after.map((cheer) => `<div class="cheer wide">${cheer.voice ? code(cheer.voice) : ""}<p><b>${esc(cheer.name)}</b>, ${t.day(n).toLocaleLowerCase(p.lang)}<br>${cheer.words ? esc(cheer.words) : t.sentVoice}</p></div>`));
      if (n === 50 && (c.letter || (p.preview && c.letterWaits)))
        pages.push(page("text", `<header><h2>${t.letter}</h2><p class="sub small">${t.letterSub}</p></header><div class="flow" data-flow>${c.letter ? plain(c.letter) : `<p class="note">${t.letterWaits}</p>`}</div>`, { id: "letter", more: t.goesOn(t.letter) }));
    }
    if (after.length) pages.push(page("text", `<header><h2>${t.cheers(s)}</h2></header><div class="flow" data-flow>${after.join("")}</div>`, { more: t.goesOn(t.cheers(s)) }));
  }

  const signatures = c.witnesses.map((x) => `<div class="signature">${x.words && `<p>${esc(x.words)}</p>`}
    <p class="hand">${x.signed ? esc(x.name) : ""}</p><p class="note">${esc(x.name)}${x.signed ? `<br>${t.signedOn(date(x.signed))}` : ""}</p></div>`).join("");
  const arrivedOn = byNumber.get(100)?.date;
  pages.push(c.complete || !p.preview
    ? page("arrival", `${emblem}<h1>${t.end}</h1><p class="sub">${t.endLine}</p>${arrivedOn ? `<p class="sub small">${t.arrived(date(arrivedOn))}</p>` : ""}
      <div class="signature own"><p class="hand"></p><p class="note">${esc(c.name)}<br>${t.walker}</p></div>`, { id: "end" })
    : page("arrival", `${emblem}<h1>${t.mapEnd}</h1><p class="sub">${t.endWaits}</p>`, { id: "end" }));
  if (signatures && c.complete) pages.push(page("text", `<header><h2>${t.signed}</h2></header><div class="flow" data-flow>${signatures}</div>`, { more: t.goesOn(t.signed) }));

  return `<!doctype html>
<html lang="${p.lang}"${p.preview ? ' class="preview"' : ""}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>${t.title}</title>
<style>
@font-face{font-family:Marcellus;src:url(/fonts/marcellus.woff2)}
@font-face{font-family:Alegreya;src:url(/fonts/alegreya-400.woff2)}
@font-face{font-family:Alegreya;font-style:italic;src:url(/fonts/alegreya-400-italic.woff2)}
@font-face{font-family:Alegreya;font-weight:700;src:url(/fonts/alegreya-700.woff2)}
@page{size:${css};margin:0}
*{box-sizing:border-box;margin:0}
html{-webkit-print-color-adjust:exact;print-color-adjust:exact;background:#0b1a26;-webkit-text-size-adjust:100%}
body{margin:0;font:17pt/25pt Alegreya,Georgia,serif;font-variant-numeric:lining-nums;color:#241a12;overflow-wrap:anywhere}
.page{position:relative;width:${w}in;height:${h}in;overflow:hidden;break-after:page;background:#f7efdc;
  padding:1.1in 1.15in;display:flex;flex-direction:column}
.page:last-child{break-after:auto}
.border{position:absolute;inset:0;width:100%;height:100%}
h1,h2,h3{font-weight:700;text-wrap:balance}
h1{font-size:50pt;line-height:56pt;color:#8f2a1b}
/* Marcellus has no even-height numbers and its 100 reads like IOO, so only words are set in it. */
.arrival h1{font-family:Marcellus,serif;font-weight:400}
h2{font-size:36pt;line-height:42pt;color:#8f2a1b}
h3{font-size:30pt;line-height:34pt;color:#1b4a63}
h4{font-size:18pt;line-height:25pt;color:#8f2a1b;margin-top:.28in}
h4 span{color:#1b4a63;font-weight:400}
.sub{font-size:20pt;line-height:28pt;text-wrap:balance}
.sub.small{font-size:16pt;line-height:23pt;color:#1b4a63}
.cover,.arrival{justify-content:center;text-align:center;gap:.3in}
.emblem{align-self:center;width:1.5in;flex:none}
/* Text that is too long for its page: app/book/flow.ts carries the rest over. */
.flow{min-height:0;overflow:hidden}
.flow p+p{margin-top:.13in}
.running{font-size:14pt;line-height:20pt;color:#1b4a63}
.more{gap:.3in}
.chapter{justify-content:center}
.chapter header{margin-bottom:.4in}
.mood{display:flex;align-items:center;gap:.14in;margin-top:.12in;font-size:16pt;color:#1b4a63}
.mood svg{width:.62in}
.said{margin-bottom:.12in}
.listen{display:flex;align-items:center;gap:.2in;margin-top:.35in;font-size:14pt;line-height:20pt;color:#1b4a63}
.listen span{max-width:2.6in}
.code{width:.95in;height:.95in;flex:none}
.listen,.note,header{flex:none}
.day{padding:.75in .85in;gap:.2in}
.flower{position:absolute;right:.85in;top:.78in;width:.42in}
.date{font-size:14pt;line-height:20pt;color:#1b4a63}
.spread{flex:1;min-height:0;display:flex;gap:.28in}
/* The gold is one flat color, because blurred shadows make a PDF very heavy. */
.frame{flex:1;min-width:0;min-height:0;display:grid;grid-template:minmax(0,1fr)/minmax(0,1fr);place-items:end center}
/* The whole photo, whatever its shape: nothing is cropped away. */
.frame img{display:block;max-width:100%;max-height:100%;border:3pt solid #b8862b}
.caption{font-size:16pt;line-height:22pt;flex:none}
.note{font-size:14pt;line-height:20pt;color:#1b4a63}
aside{flex:none;width:1.75in;display:flex;flex-direction:column;justify-content:flex-end;gap:.32in}
.cheer p{font-style:italic;font-size:14pt;line-height:19pt}
.cheer b{display:block;font-style:normal;color:#8f2a1b}
.cheer .code{display:block;margin-bottom:.08in}
.cheer.wide{display:flex;gap:.2in;align-items:start}
.cheer.wide b{display:inline}
.cheer.wide+.cheer.wide{margin-top:.24in}
.quote{flex:1;min-width:0;display:grid;place-items:center;border:3pt double #b8862b;padding:.6in}
.quote p{font-size:26pt;line-height:37pt;text-align:center;text-wrap:balance}
.hole{flex:1;display:grid;place-items:center;border:2pt dashed #cdbb8e;color:#7a6a4c}
.empty h3{color:#7a6a4c}
.empty .flower{opacity:.35}
.text{gap:.35in}
.text header+p{margin-top:-.1in}
.vow{font-size:27pt;line-height:36pt}
.try+.try{margin-top:.3in}
.try h4{margin-top:0}
.excerpt{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden;margin-top:.08in}
.strip{display:flex;gap:.1in;margin-top:.12in}
.strip img{width:1.14in;height:1.14in;object-fit:cover}
.atlas{padding:.75in .55in .55in}
.atlas header{padding-inline:.3in}
.map{flex:1;min-height:0;width:100%}
.map text{font:400 19px Alegreya,serif;fill:#241a12}
.map .place{font:400 31px Marcellus,serif;fill:#8f2a1b}
.legend{display:flex;justify-content:center;gap:.35in;font-size:14pt;min-height:.5in}
.legend span{display:flex;align-items:center;gap:.08in}
.legend svg{width:.5in}
.signature{max-width:4.6in}
.signature+.signature{margin-top:.45in}
.hand{height:.62in;border-bottom:1.5pt solid #3a2412;font:italic 28pt/.6in Alegreya,serif;color:#1b4a63;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.signature .note{margin-top:.08in}
.own{align-self:center;width:3.6in;margin-top:.35in}
.initial{float:left;position:relative;width:.98in;height:.98in;margin:.06in .17in 0 0;font:54pt/.95in Marcellus,serif;text-align:center;color:#f6dc8e;border:3pt solid #b8862b}
.initial small{position:absolute;left:.07in;top:0;font-size:24pt;line-height:.95in}
.initial.red{background:#8f2a1b}.initial.blue{background:#1b4a63}
@media screen{
html:not(.preview) .page{margin:.3in auto}
.preview{overflow:hidden}
.preview body{height:100vh;display:flex;overflow:auto hidden;scroll-snap-type:x mandatory;visibility:hidden}
.preview.settled body{visibility:visible}
.preview.settled .page>*{content-visibility:auto}
.preview .page{flex:none;zoom:var(--zoom);scroll-snap-align:center;scroll-snap-stop:always;margin-inline:calc((100vw/var(--zoom,1) - ${w}in)/2)}
}
</style></head><body data-start="${latest ? `day-${latest}` : "cover"}">${pages.join("\n")}
<script nonce="${p.nonce}">${flowScript}</script></body></html>`;
}
