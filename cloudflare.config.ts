import { bindings, defineConfig, exports } from "cf/config";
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
      BROWSER: bindings.browser(),
      MEDIA: bindings.r2({ name: "100daychallenge-media" }),
      // Set with `npm run setup` locally and `cf workers secrets` online.
      LAB_KEY: bindings.secret(),
      VAPID_PRIVATE_JWK: bindings.secret(),
    },
    exports: {
      TestReminder: exports.durableObject({ storage: "sqlite" }),
      TestBook: exports.workflow({ name: "test-book" }),
    },
  },
});
