import { test } from "node:test";
import assert from "node:assert/strict";
import { sample, sampleFindings } from "../src/core/sample";
import { validate } from "../src/server/model";
test("rejects fabricated evidence, unknown roles, duplicate grades and out-of-range scores", () => {
  const s = sample(5),
    f = sampleFindings[0];
  assert.equal(validate(s, { findings: sampleFindings }, "report").length, 4);
  for (const findings of [
    [{ ...f, quote: "fake" }],
    [{ ...f, level: 7 }],
    [f, f],
    [{ ...f, questionId: "system" }],
    [{ ...f, topic: 2 }],
    [{ ...f, quote: " " }],
  ])
    assert.throws(() => validate(s, { findings }, "report"));
});
