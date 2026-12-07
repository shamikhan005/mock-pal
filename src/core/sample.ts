import {
  create,
  question,
  plan,
  type Interview,
  type Turn,
  type Finding,
} from "./plan";

const examples = [
  [
    0,
    0,
    "I’d filter results by company and keep a separate cache for each tenant.",
  ],
  [
    0,
    1,
    "Derive the tenant and user from the verified server session. Apply an access filter in the search query before any passage reaches the model.",
  ],
  [
    1,
    0,
    "I’d use hybrid search and measure recall at five on labeled queries. I’d compare it against keyword search, separately for error codes and natural-language questions.",
  ],
  [
    2,
    0,
    "I’d budget 400 ms for retrieval, 2 seconds for generation and the rest for network overhead. I’d cap the number of context tokens per request.",
  ],
  [
    3,
    0,
    "Verify each citation against accessible passages. If there’s no support or two policies conflict, show the conflict and ask for clarification.",
  ],
] as const;
export const sampleTurns: Turn[] = examples.map(([i, n, answer]) => ({
  question: question(plan, i, n),
  answer,
  source: "text",
}));
const notes = [
  [
    "Apply an access filter in the search query",
    "You placed access checks before generation. Explain how revocation affects cached answers.",
  ],
  [
    "separately for error codes and natural-language questions",
    "You chose a labeled metric and a baseline, then checked distinct query types.",
  ],
  [
    "I’d cap the number of context tokens per request.",
    "You bounded cost and allocated time. Add a fallback for slow requests.",
  ],
  [
    "show the conflict and ask for clarification",
    "You defined a safe response. Test it against answerable cases to catch unnecessary refusals.",
  ],
];
export const sampleFindings: Finding[] = notes.map(([quote, reason], i) => ({
  topic: i,
  level: i === 1 ? 3 : 2,
  questionId: sampleTurns[i + 1].question.id,
  quote,
  reason,
  drill: plan.criteria[i].drill,
}));
export function sample(step: number): Interview {
  const ended = step >= sampleTurns.length;
  return {
    ...create("sample", "Core", 0),
    state: ended ? "ended" : "active",
    version: step,
    turns: sampleTurns.slice(0, step),
    current: sampleTurns[Math.min(step, 4)].question,
    report: ended
      ? { status: "ready", findings: sampleFindings, model: "Scripted example" }
      : undefined,
  };
}
