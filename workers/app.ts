import { createRequestHandler, RouterContextProvider } from "react-router";
import { handleLabApi } from "./lab/api.ts";
import { labGate } from "./lab/gate.ts";

export { TestBook } from "./lab/book.ts";
export { TestReminder } from "./lab/reminder.ts";

const renderPage = createRequestHandler(
  () => import("virtual:react-router/server-build"),
  import.meta.env.MODE,
);

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/lab") || url.pathname.startsWith("/api/lab")) {
      const refused = labGate(request, url, env.LAB_KEY);
      if (refused) return refused;
      const answer = await handleLabApi(request, url, env, ctx);
      if (answer) return answer;
    }
    return renderPage(request, new RouterContextProvider());
  },
} satisfies ExportedHandler<Env>;
