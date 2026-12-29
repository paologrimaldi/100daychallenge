// Draws the app icons: a gate with a flame, under the same sky as the road.
// Usage: node scripts/make-icons.mjs
import sharp from "sharp";

const out = new URL("../public/", import.meta.url).pathname;
const svg = (scale) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
<defs>
<linearGradient id="sky" x2="0" y2="1"><stop offset="0" stop-color="#06131f"/><stop offset=".45" stop-color="#0c2435"/><stop offset=".78" stop-color="#1d4654"/><stop offset="1" stop-color="#46665f"/></linearGradient>
<radialGradient id="glow"><stop offset="0" stop-color="#ffb347" stop-opacity=".6"/><stop offset=".5" stop-color="#ffb347" stop-opacity=".2"/><stop offset="1" stop-color="#ffb347" stop-opacity="0"/></radialGradient>
</defs>
<rect width="512" height="512" fill="url(#sky)"/>
<g transform="translate(256 275) scale(${scale}) translate(-256 -275)">
<circle cx="256" cy="290" r="235" fill="url(#glow)"/>
<path d="M138 446V236a118 118 0 0 1 236 0V446" fill="none" stroke="#fff3df" stroke-width="26"/>
<g transform="translate(167.5 204) scale(8.85 8.45)"><path d="M10 0C15 9 20 13 18 21C16 28 4 28 2 21C0 13 5 9 10 0Z" fill="#ff9d3c"/><path d="M10 12C13 17 14 19 13 23C12 26 8 26 7 23C6 19 7 17 10 12Z" fill="#fff0c4"/></g>
</g></svg>`);
const draw = (scale, size, file) => sharp(svg(scale)).resize(size, size).png().toFile(out + file);

await Promise.all([
  draw(1, 512, "icons/icon-512.png"),
  draw(1, 192, "icons/icon-192.png"),
  draw(1, 180, "icons/apple-touch-icon.png"),
  draw(0.76, 512, "icons/icon-maskable-512.png"), // phones may crop this one to a circle
  draw(1, 192, "favicon.ico"),
]);
