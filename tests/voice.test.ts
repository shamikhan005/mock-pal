import { test } from "node:test";
import assert from "node:assert/strict";
import { aligned } from "../src/server/voice";
import { token, trusted } from "../src/server/voice-token";
test("unknown roles and interrupted or stale questions cannot become evidence", () => {
  const question = "Which controls?";
  for (const role of ["tool", "system", "assistant"])
    assert.equal(
      aligned(
        [
          { role: "assistant", content: question },
          { role, content: "ACL" },
        ],
        question,
      ),
      undefined,
    );
  for (const content of ["Which", "What about latency?"])
    assert.equal(
      aligned(
        [
          { role: "assistant", content },
          { role: "user", content: "ACL" },
        ],
        question,
      ),
      undefined,
    );
  assert.equal(
    aligned(
      [
        { role: "assistant", content: question },
        { role: "user", content: "ACL" },
      ],
      question,
    )?.answer,
    "ACL",
  );
});
test("voice credentials are unique and tamper evident", () => {
  process.env.BETTER_AUTH_SECRET = "test";
  const value = token();
  assert.notEqual(value, token());
  assert.equal(trusted(value), true);
  assert.equal(
    trusted(value.replace(/^./, (c) => (c === "0" ? "1" : "0"))),
    false,
  );
  assert.equal(trusted(""), false);
});

test("observed spoken variants align with the complete first question", () => {
  const q =
    "How would you keep one company’s documents out of another company’s answers?";
  for (const spoken of [
    "How would you keep 1 company's documents out of another answers?",
    "How would you keep 1 company's documents out of another company's answer?",
  ]) {
    assert.equal(
      aligned(
        [
          { role: "assistant", content: spoken },
          { role: "user", content: "Server ACLs." },
        ],
        q,
      )?.intent,
      "answer",
    );
  }
});
