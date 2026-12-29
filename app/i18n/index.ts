import { useRouteLoaderData } from "react-router";
import { en, type Words } from "./en.ts";
import { es } from "./es.ts";

export type Lang = "en" | "es";
export const words: Record<Lang, Words> = { en, es };

export const pickLang = (value: string | null | undefined): Lang => (value === "es" ? "es" : "en");

/** A choice in the address wins, then the saved choice, then the phone's own language. */
export function langOf(request: Request): Lang {
  const asked = new URL(request.url).searchParams.get("lang");
  if (asked === "en" || asked === "es") return asked;
  const saved = request.headers.get("cookie")?.match(/(?:^|;\s*)lang=(en|es)/)?.[1];
  if (saved) return saved as Lang;
  for (const part of (request.headers.get("accept-language") ?? "").toLowerCase().split(",")) {
    const tag = part.trim().slice(0, 2);
    if (tag === "en" || tag === "es") return tag;
  }
  return "en";
}

export function useWords(): { lang: Lang; t: Words } {
  const lang = pickLang(useRouteLoaderData("root")?.lang);
  return { lang, t: words[lang] };
}
