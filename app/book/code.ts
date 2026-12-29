import { encode } from "uqr";
import { esc } from "./safe.ts";

/** A printed code that opens an address, as one shape so the PDF stays light. */
export function codeSvg(address: string, label: string): string {
  const { data, size } = encode(address, { ecc: "M", border: 2 });
  let d = "";
  data.forEach((row, y) => row.forEach((dark, x) => { if (dark) d += `M${x} ${y}h1v1h-1z`; }));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" class="code" role="img" aria-label="${esc(label)}" shape-rendering="crispEdges"><path d="M0 0H${size}V${size}H0z" fill="#fffaf0"/><path d="${d}" fill="#241a12"/></svg>`;
}
