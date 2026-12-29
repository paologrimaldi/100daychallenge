import { defineConfig } from "vitest/config";

// The app's own Vite plugins start a Worker, which these plain tests do not need.
export default defineConfig({ test: { include: ["test/**/*.test.ts"] } });
