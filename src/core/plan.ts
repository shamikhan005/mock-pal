export const plan = {
  version: "support-v1",
  title: "Design an AI support assistant",
  brief:
    "A B2B platform serves 500 companies. Build an assistant that answers employees’ questions from their company’s private documents. Answers must cite accessible sources and arrive within three seconds.",
  criteria: [
    {
      id: "access",
      title: "Tenant isolation",
      question:
        "How would you keep one company’s documents out of another company’s answers?",
      probes: [
        "Where in the request path would you enforce access, and which identity would you trust?",
        "What happens when access is revoked but a cached answer still exists?",
      ],
      anchors: [
        "Allows unauthorized context into generation",
        "Mentions access checks without an enforcement boundary",
        "Enforces authorized scope on the server before generation",
        "Also handles revocation and tests cross-tenant leakage",
      ],
      drill:
        "Trace one request through authentication, retrieval and cache lookup. Mark every point where access could change.",
    },
    {
      id: "quality",
      title: "Retrieval quality",
      question:
        "How would you find useful passages and tell whether retrieval is working?",
      probes: [
        "What would you measure on a labeled set of queries and passages?",
        "How would you catch regressions that an average retrieval score hides?",
      ],
      anchors: [
        "Relies only on how fluent an answer sounds",
        "Proposes retrieval without a measurable test",
        "Evaluates retrieval against relevant passages on labeled queries",
        "Also checks difficult slices or regressions against a baseline",
      ],
      drill:
        "Write three difficult queries, label the expected passages and choose a retrieval metric.",
    },
    {
      id: "budget",
      title: "Latency & cost",
      question:
        "How would you meet the three-second response target without letting inference costs grow unchecked?",
      probes: [
        "How would you divide the time budget and bound the cost of a request?",
        "Which measurements would trigger a cheaper or faster fallback under load?",
      ],
      anchors: [
        "Unbounded work with no latency or cost control",
        "Names an optimization without measurable budgets",
        "Budgets latency by stage and bounds inference cost",
        "Also measures tail latency and defines a degradation policy",
      ],
      drill:
        "Allocate three seconds across stages. Explain what gets dropped when the budget is exhausted.",
    },
    {
      id: "grounding",
      title: "Missing evidence",
      question:
        "What should the assistant do when the retrieved sources are missing or contradictory?",
      probes: [
        "What rule decides whether to answer, abstain or ask for clarification?",
        "How would you test both unsupported answers and unnecessary refusals?",
      ],
      anchors: [
        "Invents an answer or citation despite missing sources",
        "Requests citations without verifying support",
        "Checks support and abstains or escalates when evidence fails",
        "Also measures unsupported answers and false refusals on conflict cases",
      ],
      drill:
        "Create one unanswerable and one answerable query. Define a safe response and a test for each.",
    },
  ],
};
export type Plan = typeof plan;
export type Level = "Core" | "Advanced";
export type Question = {
  id: string;
  topic: number;
  probe: number;
  text: string;
};
export type Turn = {
  question: Question;
  answer: string;
  source: "text" | "voice" | "skip";
};
export type Finding = {
  topic: number;
  level: number;
  questionId: string;
  quote: string;
  reason: string;
  drill: string;
};
export type Report = {
  status:
    "queued" | "running" | "ready" | "failed" | "insufficient" | "offline";
  findings: Finding[];
  model?: string;
  error?: string;
};
export type Interview = {
  id: string;
  plan: Plan;
  level: Level;
  version: number;
  created: string;
  deadline?: string;
  ended?: string;
  state: "ready" | "active" | "thinking" | "ended";
  current: Question;
  turns: Turn[];
  report?: Report;
  parent?: string;
  note?: string;
  voice?: boolean;
};

export function question(p: Plan, topic: number, probe = 0): Question {
  const c = p.criteria[topic];
  return {
    id: c.id + "-" + probe,
    topic,
    probe,
    text: probe ? c.probes[probe - 1] : c.question,
  };
}

export function create(
  id: string,
  level: Level,
  now: number,
  parent?: Interview,
  retryId?: string,
): Interview {
  const original = parent?.turns.find((t) => t.question.id === retryId);
  if (parent && !original) throw new Error("Unknown question");
  return {
    id,
    level: parent?.level ?? level,
    plan: parent?.plan ?? plan,
    created: new Date(now).toISOString(),
    version: 0,
    state: "ready",
    current: original?.question ?? question(plan, 0),
    turns: [],
    parent: parent?.id,
  };
}

export function finish(s: Interview, now: number): Interview {
  if (s.state === "ended") return s;
  return {
    ...s,
    version: s.version + 1,
    state: "ended",
    ended: new Date(now).toISOString(),
    report: {
      status: s.turns.some((t) => t.answer) ? "queued" : "insufficient",
      findings: [],
    },
  };
}

// The policy accepts only authored questions and never reopens a terminal state.
export function advance(
  s: Interview,
  finding: Finding | undefined,
  now: number,
): Interview {
  if (s.state !== "thinking") return s;
  if (s.parent || Date.parse(s.deadline!) <= now) return finish(s, now);
  const { topic, probe } = s.current;
  const target = s.level === "Core" ? 2 : 3;
  let next: Question | undefined;
  if (
    finding &&
    finding.topic === topic &&
    finding.level < target &&
    probe < 2
  ) {
    next = question(s.plan, topic, finding.level >= 2 ? 2 : probe + 1);
  } else if (topic + 1 < s.plan.criteria.length)
    next = question(s.plan, topic + 1);
  if (!next) return finish(s, now);
  return { ...s, state: "active", version: s.version + 1, current: next };
}

export function speechIntent(value: string) {
  const t = value
    .toLowerCase()
    .trim()
    .replace(/[.?!]+$/, "");
  if (
    /^(please )?(stop|end|finish) (the |this |my )?interview( please)?$/.test(t)
  )
    return "finish";
  if (/^(stop|i'm done|i am done|wrap up)$/.test(t)) return "confirm";
  if (
    /^(thanks|thank you|ready|yes|repeat( the question)?|can you repeat( that)?)$/.test(
      t,
    )
  )
    return "repeat";
  return "answer";
}
