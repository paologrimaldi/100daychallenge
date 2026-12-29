import { index, route, type RouteConfig } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  route("lab", "routes/lab.tsx"),
  route("lab/share", "routes/lab-share.tsx"),
  route("lab/reminders", "routes/lab-reminders.tsx"),
  route("lab/book", "routes/lab-book.tsx"),
  route("lab/road", "routes/lab-road.tsx"),
] satisfies RouteConfig;
