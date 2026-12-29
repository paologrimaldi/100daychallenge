import type { Route } from "./+types/manifest";
import { langOf, words } from "../i18n/index.ts";

export function loader({ request }: Route.LoaderArgs) {
  const lang = langOf(request);
  return Response.json(
    {
      id: "/", name: words[lang].name, short_name: words[lang].shortName, lang, start_url: "/", scope: "/", display: "standalone",
      background_color: "#0b1a26", theme_color: "#0b1a26",
      icons: [
        { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
        { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    },
    { headers: { "Content-Type": "application/manifest+json" } },
  );
}
