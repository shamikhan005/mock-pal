import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
for (const width of [1280, 390]) {
  test(
    "scripted practice and exact highlights at " + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/");
      if (process.env.SNAP)
        await page.screenshot({
          path: ".local/home-" + width + ".png",
          fullPage: true,
        });
      await page.getByText("Try the sample").press("Enter");
      for (let i = 0; i < 5; i++) {
        await expect(page.getByLabel("Sample answer")).toBeVisible();
        if (i === 0 && process.env.SNAP)
          await page.screenshot({
            path: ".local/room-" + width + ".png",
            fullPage: true,
          });
        await page
          .getByRole("button", {
            name: i === 4 ? "Review feedback" : "Continue sample",
          })
          .press("Enter");
      }
      await expect(page.locator(".score-banner strong")).toHaveText("75/ 100");
      await expect(page.locator("mark")).toContainText("access filter");
      await page
        .getByRole("button", { name: /Retrieval quality/ })
        .press("Enter");
      await expect(page.locator("mark")).toContainText("error codes");
      if (process.env.SNAP)
        await page.screenshot({
          path: ".local/report-" + width + ".png",
          fullPage: true,
        });
      expect(
        await page.evaluate(() => document.body.scrollWidth <= innerWidth),
      ).toBe(true);
    },
  );
}
test("legacy endpoints removed and forged calls rejected", async ({
  request,
  baseURL,
}) => {
  for (const path of ["/api/init", "/api/vapi/webhook", "/api/sessions"]) {
    expect([404, 405]).toContain(
      (await request.post(path, { data: {} })).status(),
    );
  }
  for (const path of [
    "/api/voice/chat/completions",
    "/api/voice/events",
    "/api/interviews",
  ]) {
    expect((await request.post(path, { data: {} })).status()).toBe(403);
  }
  expect(
    (
      await request.post("/api/interviews", {
        data: {},
        headers: { Origin: baseURL! },
      })
    ).status(),
  ).toBe(401);
});
test("account, reload, review, targeted retry, logout and deletion", async ({
  page,
}) => {
  test.skip(!process.env.TEST_DB);
  const email = randomUUID() + "@example.org",
    password = randomUUID();
  await page.goto("/login");
  if (process.env.SNAP)
    await page.screenshot({
      path: ".local/login-redesign.png",
      fullPage: true,
    });
  await page.getByText("Create a practice account").click();
  await page.getByLabel("Name").fill("Synthetic");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  if (process.env.SNAP)
    await page.screenshot({
      path: ".local/dashboard-redesign.png",
      fullPage: true,
    });
  await page.getByText("Set up interview").click();
  await page.getByText("Enter interview room").click();
  await expect(page).toHaveURL(/\/practice\/[\w-]+$/);
  await page.locator(".prompt").waitFor();
  const voiceAvailable = await page.getByText("Ready to talk?").isVisible();
  if (voiceAvailable) {
    await expect(page.getByText("Start voice interview")).toBeDisabled();
    if (process.env.SNAP)
      await page.screenshot({
        path: ".local/voice-redesign.png",
        fullPage: true,
      });
    await page.evaluate(() =>
      Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
        configurable: true,
        value: () => Promise.reject(new Error("Denied")),
      }),
    );
    await page.getByText("Test audio").click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText(
      "Microphone unavailable",
    );
    await page.evaluate(() =>
      Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
        value: async () => new MediaStream(),
      }),
    );
    await page.route("**/api/interviews/*/voice", async (route) => {
      const session = await page.request.get(
        route
          .request()
          .url()
          .replace(/\/voice$/, ""),
      );
      const active = await session.json();
      expect(active.state).toBe("active");
      expect(route.request().postDataJSON()).toEqual({
        consent: true,
        expected: active.version,
      });
      await route.fulfill({
        status: 503,
        json: { message: "Voice provider unavailable." },
      });
    });
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Start voice interview" }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText(
      "Voice provider unavailable.",
    );
    await page.getByText("Use written practice").click();
  } else {
    await page.getByText("Begin written practice").click();
  }
  const answer =
    "The server filters by verified tenant and document access before retrieval.";
  await page.getByLabel("Your answer").fill(answer);
  await page.getByText("Submit answer").click();
  await expect(page.getByText(/Saved turns/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Saved turns/)).toBeVisible();
  await page.getByRole("button", { name: "End", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Practice review" }),
  ).toBeVisible();
  await expect(page.getByText(answer, { exact: false }).last()).toBeVisible();
  if (process.env.LIVE_REPORT)
    await expect(page.locator("mark")).toBeVisible({ timeout: 30000 });
  const original = page.url();
  await page.getByText("Retry this question").first().click();
  await page.waitForURL(
    (url) => url.href !== original && url.pathname.startsWith("/practice/"),
  );
  await page.locator(".prompt").waitFor();
  if (await page.getByText("Use written practice").count())
    await page.getByText("Use written practice").click();
  await page.getByText("Begin written practice").click();
  await page
    .getByLabel("Your answer")
    .fill(
      "A verified session scopes the search, and cache hits recheck access.",
    );
  await page.getByText("Submit answer").click();
  await expect(page.getByText("Previous attempt")).toBeVisible();
  const deleteInterview = page.getByRole("button", {
    name: "Delete interview",
    exact: true,
  });
  const interviewDialog = page.getByRole("dialog", {
    name: "Delete this interview?",
  });
  await deleteInterview.click();
  await expect(
    interviewDialog.getByRole("button", { name: "Cancel" }),
  ).toBeFocused();
  await interviewDialog.getByRole("button", { name: "Cancel" }).click();
  await expect(interviewDialog).toBeHidden();
  await expect(deleteInterview).toBeFocused();
  await deleteInterview.click();
  if (process.env.SNAP)
    await interviewDialog.screenshot({
      path: ".local/delete-confirmation.png",
    });
  await interviewDialog
    .getByRole("button", { name: "Delete interview" })
    .click();
  await expect(page.getByText("Recent interviews")).toBeVisible();
  await page.goto("/account");
  await page.getByText("Sign out").click();
  await expect(
    page.getByRole("link", { name: "Sign in", exact: true }),
  ).toBeVisible();
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Recent interviews")).toBeVisible();
  await page.goto("/account");
  const deleteAccount = page.getByRole("button", {
    name: "Delete practice account",
  });
  const accountDialog = page.getByRole("dialog", {
    name: "Delete your practice account?",
  });
  await deleteAccount.click();
  await page.keyboard.press("Escape");
  await expect(accountDialog).toBeHidden();
  await expect(deleteAccount).toBeFocused();
  await deleteAccount.click();
  await accountDialog
    .getByRole("button", { name: "Delete practice account" })
    .click();
  await expect(
    page.getByRole("link", { name: "Sign in", exact: true }),
  ).toBeVisible();
});
