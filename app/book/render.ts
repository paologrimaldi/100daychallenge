import type { Lang } from "../i18n/index.ts";
import { borderSvg, dayFlower, emblem } from "./border.ts";

/**
 * The test book: a plain page designed for print, so the preview and the PDF
 * are the same thing. Phase 5 replaces its sample words with a real journey.
 */
const text = {
  en: {
    title: "My 100 Days",
    sub: "The story of my road from Marathon to Athens",
    stage: (s: number) => `Stage ${s}`,
    days: (from: number, to: number) => `Days ${from} to ${to}`,
    day: (d: number) => `Day ${d}`,
    said: (d: number) => `What I said on day ${d}`,
    journal: "These ten days asked more of me than I had promised to give. It rained for three of them, and I almost stayed in bed on the second. A friend talked me into it, so I went, late and in a bad mood, and came home happy. I no longer ask myself whether I will go today. I only ask when.",
    lines: ["Legs were heavy for the first kilometre. Then the sun came over the hill.", "Short and slow, but done before breakfast.", "Went with a friend. We talked the whole way.", "Rain again. Nobody else was out there.", "The best morning so far."],
    cheer: "Ana wrote: <em>“Keep going, I am two days behind you.”</em>",
    end: "I reached Athens",
    endLine: "100 days. I did it, one day at a time.",
  },
  es: {
    title: "Mis 100 días",
    sub: "La historia de mi camino de Maratón a Atenas",
    stage: (s: number) => `Etapa ${s}`,
    days: (from: number, to: number) => `Días ${from} a ${to}`,
    day: (d: number) => `Día ${d}`,
    said: (d: number) => `Lo que conté el día ${d}`,
    journal: "Estos diez días me pidieron más de lo que había prometido dar. Llovió en tres de ellos, y el segundo casi me quedé en la cama. Una amiga me animó a salir, así que fui, tarde y de mal humor, y volví feliz. ¿Voy hoy? Ya no me lo pregunto. ¡Solo pregunto a qué hora!",
    lines: ["Me pesaban las piernas el primer kilómetro. Entonces salió el sol.", "Corto y lento, pero hecho antes del desayuno.", "Fui con un amigo. Hablamos todo el camino.", "Otra vez lluvia. No había nadie más.", "La mejor mañana de este año."],
    cheer: "Ana escribió: <em>«¡Sigue! Voy dos días detrás de ti».</em>",
    end: "Llegué a Atenas",
    endLine: "100 días. Lo logré, día a día.",
  },
};

/** Splits off the letter for the painted square, keeping an opening ¿ or “ in the text before it. */
export function initialOf(words: string): { before: string; letter: string; rest: string } | null {
  const found = words.trim().match(/^([^\p{L}\p{N}]*)([\p{L}\p{N}]\p{M}*)([^]*)$/u);
  return found && { before: found[1], letter: found[2].toLocaleUpperCase(), rest: found[3] };
}

const PAPER = { letter: { w: 8.5, h: 11, css: "8.5in 11in" }, a4: { w: 8.268, h: 11.693, css: "210mm 297mm" } };

export function renderTestBook(lang: Lang, paper: keyof typeof PAPER): string {
  const t = text[lang];
  const { w, h, css } = PAPER[paper];
  const border = borderSvg(w, h);
  const page = (inner: string, kind: string) => `<section class="page ${kind}">${kind === "day" ? "" : border}${inner}</section>`;
  const journal = (words: string, colour: string) => {
    const first = initialOf(words);
    if (!first) return "";
    return `<p class="journal"><span class="initial ${colour}">${first.before && `<small>${first.before}</small>`}${first.letter}</span>${first.rest}</p>`;
  };

  const pages = [page(`${emblem}<h1>${t.title}</h1><p class="sub">${t.sub}</p>`, "cover")];
  for (let s = 1; s <= 10; s++) {
    const last = s * 10;
    pages.push(page(
      `<header><h2>${t.stage(s)}</h2><p class="sub">${t.days(last - 9, last)}</p></header>
      <div><p class="note">${t.said(last)}</p>${journal(t.journal, s % 2 ? "red" : "blue")}</div>`, "chapter"));
    for (let d = last - 9; d <= last; d++) {
      pages.push(page(
        `<h3>${t.day(d)}</h3>${dayFlower(d)}
        <div class="frame"><img src="/api/lab/photo/${d}" alt=""></div>
        <p class="caption">${t.lines[d % 5]}</p>${d % 4 ? "" : `<p class="note">${t.cheer}</p>`}`, "day"));
    }
  }
  pages.push(page(`${emblem}<h1 class="arrival">${t.end}</h1><p class="sub">${t.endLine}</p>`, "cover"));

  return `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${t.title}</title>
<style>
@font-face{font-family:Marcellus;src:url(/fonts/marcellus.woff2)}
@font-face{font-family:Alegreya;src:url(/fonts/alegreya-400.woff2)}
@font-face{font-family:Alegreya;font-style:italic;src:url(/fonts/alegreya-400-italic.woff2)}
@font-face{font-family:Alegreya;font-weight:700;src:url(/fonts/alegreya-700.woff2)}
@page{size:${css};margin:0}
*{box-sizing:border-box;margin:0}
html{-webkit-print-color-adjust:exact;print-color-adjust:exact;background:#0b1a26}
body{font:17pt/25pt Alegreya,Georgia,serif;font-variant-numeric:lining-nums;color:#241a12}
.page{position:relative;width:${w}in;height:${h}in;overflow:hidden;break-after:page;background:#f7efdc;
  padding:1.1in 1.15in;display:flex;flex-direction:column}
.page:last-child{break-after:auto}
.border{position:absolute;inset:0;width:100%;height:100%}
h1,h2,h3{font-weight:700;text-wrap:balance}
h1{font-size:50pt;line-height:56pt;color:#8f2a1b}
/* Marcellus has no even-height numbers and its 100 reads like IOO, so only words are set in it. */
.arrival{font-family:Marcellus,serif;font-weight:400}
h2{font-size:36pt;line-height:42pt;color:#8f2a1b}
h3{font-size:30pt;line-height:34pt;color:#1b4a63}
.sub{font-size:20pt;line-height:28pt;text-wrap:balance}
.cover{justify-content:center;text-align:center;gap:.3in}
.emblem{align-self:center;width:1.5in}
.chapter{justify-content:center;gap:.45in}
.day{padding:.75in .85in;gap:.2in}
.flower{position:absolute;right:.85in;top:.78in;width:.42in}
/* The gold is one flat colour, because blurred shadows make a PDF very heavy. */
.frame{flex:1;min-height:0;border:3pt solid #b8862b}
.frame img{display:block;width:100%;height:100%;object-fit:cover}
.caption{font-size:16pt;line-height:22pt}
.note{font-size:14pt;line-height:20pt;color:#1b4a63}
.chapter .note{margin-bottom:.12in}
.initial{float:left;position:relative;width:.98in;height:.98in;margin:.06in .17in 0 0;font:54pt/.95in Marcellus,serif;text-align:center;color:#f6dc8e;border:3pt solid #b8862b}
.initial small{position:absolute;left:.07in;top:0;font-size:24pt;line-height:.95in}
.initial.red{background:#8f2a1b}.initial.blue{background:#1b4a63}
@media screen{.page{margin:.3in auto}}
</style></head><body>${pages.join("\n")}</body></html>`;
}
