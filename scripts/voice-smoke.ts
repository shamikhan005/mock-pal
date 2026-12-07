import { chromium } from "@playwright/test";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";

async function run() {
  const baseURL = process.env.APP_URL!,
    wave = resolve(".local/fake.wav");
  if (
    !existsSync(wave) ||
    !baseURL.startsWith("http://localhost:") ||
    process.env.VOICE_TEST !== "true"
  )
    throw new Error(
      "Local smoke test requires explicit opt-in and synthetic audio",
    );
  const chrome = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL,
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      "--use-file-for-fake-audio-capture=" + wave,
      "--autoplay-policy=no-user-gesture-required",
    ],
  });
  const page = await chrome.newPage({ baseURL });
  const headers = { Origin: baseURL },
    id = randomUUID();
  try {
    const signup = await page.request.post("/api/auth/sign-up/email", {
      headers,
      data: {
        name: "Voice Test",
        email: id + "@example.org",
        password: randomUUID(),
      },
    });
    if (!signup.ok()) throw new Error("Could not create test account");
    await page.request.post("/api/interviews", {
      headers,
      data: { key: id, level: "Advanced" },
    });
    await page.goto("/practice/" + id);
    await page.getByRole("heading", { name: "Ready to talk?" }).waitFor();
    const allowed = await page.getByText(/Up to \d+ seconds/).textContent();
    if (!allowed?.match(/Up to (?:[1-3]\d|40) seconds/))
      throw new Error("Test must be capped at 40 seconds");
    await page.getByRole("checkbox").check();
    const res = page.waitForResponse((r) => r.url().endsWith("/voice"), {
      timeout: 26000,
    });
    await page.getByText("Start voice interview").click();
    const r = await res;
    console.log("Dial status", r.status());
    if (!r.ok()) throw new Error((await r.json()).message);
    let prev = "";
    const started = Date.now();
    while (Date.now() - started < 44000) {
      await page.waitForTimeout(1000);
      const indicator = await page.locator(".voice strong").allTextContents();
      const state = indicator.join(" ");
      if (state !== prev) {
        console.log(Math.round((Date.now() - started) / 1000), state);
        prev = state;
      }
      const s = await (await page.request.get("/api/interviews/" + id)).json();
      if (s.turns?.some((t: { source: string }) => t.source === "voice")) {
        console.log("Accepted voice response", s.turns[0].question.id);
        await page.getByText("Switch to text").click();
        await page.getByLabel("Your answer").waitFor();
        console.log("Text handoff verified");
        return;
      }
      if (!s.voice) break;
    }
    throw new Error("No accepted synthetic voice answer");
  } finally {
    await page.request.delete("/api/account", { headers }).catch(() => {});
    await chrome.close();
  }
}
run().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
