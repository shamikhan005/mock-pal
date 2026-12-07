import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  workers: 1,
  timeout: 60000,
  use: {
    baseURL: process.env.APP_URL || "http://localhost:3000",
    channel: process.env.BROWSER_CHANNEL,
  },
  webServer: process.env.EXTERNAL_SERVER
    ? undefined
    : {
        command: "node node_modules/next/dist/bin/next start -H 127.0.0.1",
        url: "http://127.0.0.1:3000",
        timeout: 40000,
      },
});
