import { useEffect } from "react";
import { isRouteErrorResponse, Links, Meta, Outlet, Scripts, ScrollRestoration, useRouteError } from "react-router";
import type { Route } from "./+types/root";
import "./app.css";
import "./screens.css";
import "./gates.css";
import "./book.css";
import { langOf, useWords, words } from "./i18n/index.ts";

export function loader({ request }: Route.LoaderArgs) {
  const lang = langOf(request);
  const key = request.headers.get("cookie")?.match(/(?:^|;\s*)lab_key=([^;]+)/)?.[1];
  const lab = new URL(request.url).pathname.startsWith("/lab");
  const manifest = !lab ? `/app.webmanifest?lang=${lang}` : `/lab/app.webmanifest?lang=${lang}${key ? `&key=${key}` : ""}`;
  return { lang, manifest };
}

export const meta: Route.MetaFunction = ({ loaderData }) => [
  { title: words[loaderData?.lang ?? "en"].name },
  { name: "robots", content: "noindex" },
];

export default function App({ loaderData }: Route.ComponentProps) {
  const { lang, manifest } = loaderData;
  useEffect(() => {
    document.cookie = `lang=${lang}; path=/; max-age=31536000; samesite=lax`;
  }, [lang]);
  return (
    <html lang={lang}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="theme-color" content="#0b1a26" />
        <meta name="apple-mobile-web-app-title" content={words[lang].shortName} />
        <link rel="manifest" href={manifest} />
        <link rel="icon" type="image/png" href="/icons/icon-192.png" />
        <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
        <link rel="preload" href="/fonts/marcellus.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <Meta />
        <Links />
      </head>
      <body>
        <Outlet />
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export function ErrorBoundary() {
  const error = useRouteError();
  const { lang, t } = useWords();
  if (!isRouteErrorResponse(error)) console.error(error);
  return (
    <html lang={lang}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{t.name}</title>
        <Links />
      </head>
      <body>
        <main className="page">
          <h1>{t.error.title}</h1>
          <a className="button" href="/">{t.error.back}</a>
        </main>
      </body>
    </html>
  );
}
