import { bindings, defineConfig, exports, triggers } from "cf/config";
import * as entrypoint from "./workers/app.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "100daychallenge",
    entrypoint,
    compatibilityDate: "2026-12-07",
    compatibilityFlags: ["nodejs_compat"],
    domains: ["100daychallenge.app"],
    observability: { enabled: true },
    env: {
      // Writes down what people say.
      AI: bindings.ai(),
      BROWSER: bindings.browser(),
      DB: bindings.d1({ id: "0ec2d6de-4627-4400-9fb3-a173f3101518", name: "100daychallenge" }),
      EMAIL: bindings.sendEmail({ allowedSenderAddresses: ["codes@100daychallenge.app"] }),
      MEDIA: bindings.r2({ name: "100daychallenge-media" }),
      // Set with `npm run setup` locally and `cf workers secrets` online.
      LAB_KEY: bindings.secret(),
      VAPID_PRIVATE_JWK: bindings.secret(),
      AUTH_SECRET: bindings.secret(),
      TURNSTILE_SECRET: bindings.secret(),
      // Where reports about cheers and pages are sent.
      KEEPER_EMAIL: bindings.secret(),
    },
    // Looks for reminders that are due.
    triggers: [triggers.scheduled({ schedule: "*/5 * * * *" })],
    exports: {
      TestReminder: exports.durableObject({ storage: "sqlite" }),
      BookPrinter: exports.workflow({ name: "book" }),
      TestBook: exports.workflow({ name: "test-book" }),
    },
  },
});
