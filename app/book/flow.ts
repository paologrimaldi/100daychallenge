/**
 * Runs inside the book. Words that do not fit their page continue on new pages
 * after it, so nothing anyone wrote is ever cut off. It is plain text because
 * it is written into the page, for the preview and the PDF alike.
 */
export const flowScript = `
(async () => {
  const over = (box) => box.scrollHeight > box.clientHeight + 1;
  /** Puts back as much of a paragraph as fits, and returns the rest. */
  function split(box, p) {
    const text = p.lastChild;
    if (!text || text.nodeType !== 3) return p;
    const all = text.data, alone = !box.children.length;
    box.append(p);
    let low = 0, high = all.length;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      text.data = all.slice(0, middle);
      if (over(box)) high = middle - 1; else low = middle;
    }
    let cut = low;
    if (cut < all.length) {
      const space = all.slice(0, cut + 1).search(/\\s\\S*$/);
      if (space > 0) cut = space;
      else if (/[\\uDC00-\\uDFFF]/.test(all[cut])) cut--;
    }
    if (alone) cut = Math.max(cut, 1);
    else if (cut < 90) { p.remove(); text.data = all; return p; }
    text.data = all.slice(0, cut);
    const rest = p.cloneNode(false);
    rest.append(all.slice(cut).trimStart());
    return rest.textContent ? rest : null;
  }
  function spill(page) {
    const box = page.querySelector("[data-flow]");
    if (!box || !over(box)) return null;
    const next = document.createElement("section");
    next.className = "page more";
    next.dataset.more = page.dataset.more;
    const title = document.createElement("p");
    title.className = "running";
    title.textContent = page.dataset.more;
    const room = box.cloneNode(false);
    next.append(title, room);
    let last = null;
    while (over(box) && box.children.length) {
      last = box.lastElementChild;
      last.remove();
      room.prepend(last);
    }
    last.remove();
    const rest = last.matches("p") ? split(box, last) : last;
    // A block that fits no page at all would otherwise move on forever.
    if (rest === last && !box.children.length) box.append(rest);
    else if (rest) room.prepend(rest);
    if (!room.children.length) return null;
    page.after(next);
    return next;
  }
  await document.fonts.ready;
  for (const first of [...document.querySelectorAll(".page[data-more]")])
    for (let page = first; page; page = spill(page));
  const pages = [...document.querySelectorAll(".page")];
  if (document.documentElement.classList.contains("preview")) {
    const [wide, tall] = [pages[0].offsetWidth, pages[0].offsetHeight];
    const fit = () => {
      const now = at();
      document.documentElement.style.setProperty("--zoom", Math.min(innerWidth / wide, innerHeight / tall));
      show(now);
    };
    const shelf = document.body;
    const off = (page) => { const { left, width } = page.getBoundingClientRect(); return left + width / 2 - innerWidth / 2; };
    const at = () => pages.reduce((best, page, i) => (Math.abs(off(page)) < Math.abs(off(pages[best])) ? i : best), 0);
    const show = (n, smooth) => shelf.scrollTo({ left: shelf.scrollLeft + off(pages[Math.max(0, Math.min(pages.length - 1, n))]), behavior: smooth ? "smooth" : "instant" });
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const tell = () => parent.postMessage({ book: "page", at: at(), of: pages.length }, location.origin);
    addEventListener("message", ({ origin, data }) => {
      if (origin !== location.origin || !data) return;
      if (data.ask) tell();
      if (data.turn) show(at() + data.turn, !still);
      if (data.go) { const n = pages.findIndex((p) => p.id === data.go); if (n >= 0) show(n); }
    });
    let wait;
    shelf.addEventListener("scroll", () => { clearTimeout(wait); wait = setTimeout(tell, 60); });
    addEventListener("resize", fit);
    fit();
    const start = pages.findIndex((p) => p.id === document.body.dataset.start);
    if (start > 0) show(start);
    document.documentElement.classList.add("settled");
    tell();
  }
  document.documentElement.dataset.pages = pages.length;
})();
`;
