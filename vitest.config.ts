import { defineConfig } from "vitest/config";
import vue from "@vitejs/plugin-vue";

export default defineConfig({
  plugins: [vue()],
  test: {
    environment: "happy-dom",
    // Use happy-dom's per-window storage instead of Node's file-backed global.
    execArgv: "localStorage" in globalThis ? ["--no-experimental-webstorage"] : [],
    include: ["packages/**/*.test.ts"]
  }
});
