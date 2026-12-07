import { test } from "node:test";
import assert from "node:assert/strict";
import { advance, finish, speechIntent, question } from "../src/core/plan";
import { sample, sampleFindings } from "../src/core/sample";

test("stop at the follow-up cap stays terminal even after late inference", () => {
  const s = sample(1);
  const ended = finish({ ...s, current: question(s.plan, 0, 2) }, 1);
  assert.equal(advance(ended, sampleFindings[0], 2), ended);
  assert.equal(finish(ended, 3), ended);
  assert.equal(speechIntent("Thanks"), "repeat");
  assert.equal(speechIntent("Stop the interview."), "finish");
  assert.equal(speechIntent("I'm done"), "confirm");
});
test("no scores for an empty session", () =>
  assert.equal(finish(sample(0), 0).report?.status, "insufficient"));
test("advanced probe is bounded and the actual question is preserved", () => {
  const s = sample(1);
  const next = advance(
    { ...s, state: "thinking", level: "Advanced" },
    sampleFindings[0],
    0,
  );
  assert.equal(next.current.probe, 2);
  assert.equal(
    advance({ ...next, state: "thinking" }, sampleFindings[0], 0).current.topic,
    1,
  );
  assert.equal(advance(next, sampleFindings[0], 0), next);
});
