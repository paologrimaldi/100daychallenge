import { index, route, type RouteConfig } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  route("start", "routes/start.tsx"),
  route("in", "routes/sign-in.tsx"),
  route("log", "routes/log.tsx"),
  route("friends", "routes/friends.tsx"),
  route("book", "routes/book.tsx"),
  route("listen/:voice", "routes/listen.tsx"),
  route("settings", "routes/settings.tsx"),
  route("privacy", "routes/privacy.tsx"),
  route("r/:slug", "routes/road.tsx"),
  route("r/:slug/:date", "routes/day.tsx"),
  route("app.webmanifest", "routes/manifest.ts"),
  route("lab", "routes/lab.tsx"),
  route("lab/share", "routes/lab-share.tsx"),
  route("lab/reminders", "routes/lab-reminders.tsx"),
  route("lab/book", "routes/lab-book.tsx"),
  route("lab/import", "routes/lab-import.tsx"),
  route("lab/road", "routes/lab-road.tsx"),
] satisfies RouteConfig;
