import { createRequestHandler, RouterContextProvider } from "react-router";
import { requestContext } from "../app/context.ts";
import { handleApi } from "./api.ts";
import { handleAuth, personIdOf } from "./auth.ts";
import { handleBook } from "./book/api.ts";
import { handleLabApi } from "./lab/api.ts";
import { labGate } from "./lab/gate.ts";
import { sendDueReminders } from "./reminders.ts";

export { BookPrinter } from "./book/printer.ts";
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
    if (url.pathname.startsWith("/api/auth/")) return handleAuth(request, url, env);
    const book = await handleBook(request, url, env);
    if (book) return book;
    const answer = await handleApi(request, url, env);
    if (answer) return answer;
    const context = new RouterContextProvider();
    context.set(requestContext, { env, me: await personIdOf(request, env) });
    return renderPage(request, context);
  },
  async scheduled(event, env) {
    await sendDueReminders(env, event.scheduledTime, "https://100daychallenge.app");
  },
} satisfies ExportedHandler<Env>;
