import { cloudflare } from "@cloudflare/vite-plugin";
import { reactRouter } from "@react-router/dev/vite";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    // Voice to text only runs on Cloudflare. REMOTE=1 uses a signed-in account during development;
    // without it, recordings are kept but not written down.
    cloudflare({ viteEnvironment: { name: "ssr" }, remoteBindings: process.env.REMOTE === "1" }),
    reactRouter(),
  ],
  build: { target: "es2022" },
});
