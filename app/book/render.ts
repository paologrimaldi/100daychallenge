import type { Lang } from "../i18n/index.ts";

/**
 * The test book: a plain page designed for print, so the preview and the PDF
 * are the same thing. Phase 5 replaces its sample words with a real journey.
 */
const text = {
  en: {
    title: "The Chronicle of One Hundred Days",
    sub: "being the true account of a road from Marathon to Athens",
    stages: ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"].map((n) => `The ${n} stage`),
    day: "Day",
    spoken: (d: number) => `Spoken on day ${d}`,
    journal: "These ten days asked more of me than I had promised to give. It rained for three of them, and I almost stayed in bed on the second. A friend called me out on it, so I went, late and in a bad mood, and came home happy. I no longer ask myself whether I will go today. I only ask when.",
    lines: ["Legs were heavy for the first kilometre. Then the sun came over the hill.", "Short and slow, but done before breakfast.", "Went with a friend. We talked the whole way.", "Rain again. Nobody else was out there.", "The best morning so far."],
    cheer: "Written in the margin: “Keep going, I am two days behind you.”",
    end: "Athens",
    endLine: "Forty-two kilometres and one hundred and ninety-five metres, in one hundred days.",
  },
  es: {
    title: "La Crónica de los Cien Días",
    sub: "relato verdadero de un camino de Maratón a Atenas",
    stages: ["primera", "segunda", "tercera", "cuarta", "quinta", "sexta", "séptima", "octava", "novena", "décima"].map((n) => `La ${n} etapa`),
    day: "Día",
    spoken: (d: number) => `Dicho en el día ${d}`,
    journal: "Estos diez días me pidieron más de lo que había prometido dar. Llovió en tres de ellos, y el segundo casi me quedé en la cama. Una amiga me lo reclamó, así que salí, tarde y de mal humor, y volví feliz. ¿Voy hoy? Ya no me lo pregunto. ¡Solo pregunto a qué hora!",
    lines: ["Me pesaban las piernas el primer kilómetro. Entonces salió el sol.", "Corto y lento, pero hecho antes del desayuno.", "Fui con un amigo. Hablamos todo el camino.", "Otra vez lluvia. No había nadie más.", "La mejor mañana de este año."],
    cheer: "Escrito al margen: «Sigue, voy dos días detrás de ti.»",
    end: "Atenas",
    endLine: "Cuarenta y dos kilómetros y ciento noventa y cinco metros, en cien días.",
  },
};

export function roman(n: number): string {
  let out = "";
  for (const [value, mark] of [[100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]] as const) {
    while (n >= value) { out += mark; n -= value; }
  }
  return out;
}

const PAPER = { letter: { w: 8.5, h: 11, css: "8.5in 11in" }, a4: { w: 8.268, h: 11.693, css: "210mm 297mm" } };

export function renderTestBook(lang: Lang, paper: keyof typeof PAPER): string {
  const t = text[lang];
  const { w, h, css } = PAPER[paper];
  const page = (inner: string, kind = "", n?: number) =>
    `<section class="page ${kind}">${inner}${n ? `<footer>${roman(n)}</footer>` : ""}</section>`;
  const initial = (words: string, colour: string) =>
    `<p class="text"><span class="initial ${colour}">${words[0]}</span>${words.slice(1)}</p>`;

  const pages = [page(`<h1>${t.title}</h1><p class="sub">${t.sub}</p>`, "cover")];
  for (let s = 0; s < 10; s++) {
    pages.push(page(`<h2>${t.stages[s]}</h2>${initial(t.journal, s % 2 ? "blue" : "red")}<p class="note blue-ink">${t.spoken((s + 1) * 10)}</p>`, "chapter"));
    for (let i = 1; i <= 10; i++) {
      const d = s * 10 + i;
      pages.push(page(
        `<h3>${t.day} ${roman(d)}</h3>
        <div class="frame"><img src="/api/lab/photo/${d}" alt=""></div>
        <p class="text">${t.lines[d % 5]}</p>${d % 4 ? "" : `<p class="note">${t.cheer}</p>`}`, "day", d));
    }
  }
  pages.push(page(`<h1>${t.end}</h1><p class="sub">${t.endLine}</p>`, "cover"));

  return `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${t.title}</title>
<style>
@font-face{font-family:Uncial;src:url(/fonts/uncial-antiqua.woff2)}
@font-face{font-family:Fell;src:url(/fonts/im-fell-english.woff2)}
@font-face{font-family:Fell;font-style:italic;src:url(/fonts/im-fell-english-italic.woff2)}
@page{size:${css};margin:0}
*{box-sizing:border-box;margin:0}
html{-webkit-print-color-adjust:exact;print-color-adjust:exact;background:#3a2c1c}
body{font:19pt/1.36 Fell,Georgia,serif;color:#2c1a0c}
.page{position:relative;width:${w}in;height:${h}in;overflow:hidden;break-after:page;background:#ecdfc2 url(/book-page.jpg) 0 0/100% 100%;
  padding:1.05in 1.1in .95in 1.2in;display:flex;flex-direction:column;gap:.18in}
.page:last-child{break-after:auto}
h1,h2,h3{font-family:Uncial,serif;font-weight:400;line-height:1.1;text-wrap:balance}
h1{font-size:50pt;color:#8c2415}
h2{font-size:38pt;color:#8c2415}
h3{font-size:30pt;color:#24458c}
.cover{justify-content:center;text-align:center;gap:.4in}
.sub{font-style:italic;font-size:22pt}
.chapter{justify-content:center;gap:.35in}
/* The gold is flat bands, because blurred shadows make a PDF very heavy. */
.frame{flex:1;min-height:0;padding:.09in;background:linear-gradient(135deg,#fbe7a0,#d9a63a 45%,#f7dc86 60%,#a87318);border:1.5pt solid #4a2f12}
.frame img{display:block;width:100%;height:100%;object-fit:cover;border:1pt solid #4a2f12}
.initial{float:left;width:1.05in;height:1.05in;margin:.05in .16in 0 0;font:58pt/1.02in Uncial,serif;text-align:center;color:#fbe7a0;border:3pt solid #d9a63a;outline:1pt solid #4a2f12}
.initial.red{background:#8c2415}.initial.blue{background:#24458c}
.note{font-style:italic;font-size:16pt;color:#8c2415}.blue-ink{color:#24458c}
footer{position:absolute;left:0;right:0;bottom:.62in;text-align:center;font-size:13pt}
@media screen{.page{margin:.3in auto}}
</style></head><body>${pages.join("\n")}</body></html>`;
}
