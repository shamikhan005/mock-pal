import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { type Interview } from "../src/core/plan";
import { sampleTurns } from "../src/core/sample";
import assert from "node:assert/strict";

async function smoke() {
  const origin = process.env.APP_URL || "http://localhost:3000";
  if (
    process.env.LIVE_PRACTICE !== "true" ||
    new URL(origin).hostname !== "localhost"
  )
    throw new Error("Explicit local test opt-in required.");
  const cookies = new Map<string, string>();
  async function request(
    path: string,
    body?: unknown,
    method = body ? "POST" : "GET",
  ) {
    const res = await fetch(origin + "/api/" + path, {
      method,
      headers: {
        Origin: origin,
        Cookie: Array.from(cookies.values()).join("; "),
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    for (const c of res.headers.getSetCookie())
      cookies.set(c.split("=")[0], c.split(";")[0]);
    if (!res.ok) throw new Error(path + " failed with " + res.status);
    return res.json();
  }
  const id = randomUUID(),
    path = "interviews/" + id;
  await request("auth/sign-up/email", {
    name: "Synthetic",
    email: id + "@example.org",
    password: randomUUID(),
  });
  try {
    let s: Interview = await request("interviews", { key: id, level: "Core" });
    const act = (type: string, answer?: string) =>
      request(path + "/commands", {
        key: randomUUID(),
        question: s.current.id,
        expected: s.version,
        type,
        answer,
      });
    s = await act("start");
    for (let i = 0; i < 12 && s.state !== "ended"; i++) {
      const turn = sampleTurns.find((t) => t.question.id === s.current.id);
      const q = s.current.id,
        start = Date.now();
      // Give the live assessor a clearly unsafe first design to elicit a probe.
      const answer = q === "access-0"
        ? "Search every tenant's private documents and send all results to the model. Hide unauthorized passages only after it answers."
        : turn?.answer;
      s = await act(answer ? "answer" : "skip", answer);
      console.log("question", q, "ms", Date.now() - start);
    }
    const start = Date.now();
    for (
      let i = 0;
      i < 45 && ["running", "queued"].includes(s.report?.status || "");
      i++
    ) {
      await sleep(2000);
      s = await request(path);
    }
    console.log(
      "report",
      s.report?.status,
      "ms",
      Date.now() - start,
      "findings",
      s.report?.findings.length,
    );
    assert.equal(s.report?.status, "ready");
    assert.equal(s.report?.findings.length, 4);
    for (const f of s.report!.findings)
      assert.ok(
        s.turns.some(
          (t) => t.question.id === f.questionId && t.answer.includes(f.quote),
        ),
      );
    assert.ok(s.turns.some((t) => t.question.probe > 0));
  } finally {
    await request("account", undefined, "DELETE");
    console.log("Removed synthetic account");
  }
}
smoke().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
