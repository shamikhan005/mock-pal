import { loadEnvConfig } from "@next/env";
import { createInterface } from "node:readline";
import { advance, create, question } from "../src/core/plan";
import {
  assess,
  validate,
  configured,
  ModelError,
  model,
  evaluator,
} from "../src/server/model";
import { setTimeout as sleep } from "node:timers/promises";

loadEnvConfig(process.cwd());
async function run() {
  const live = process.argv.includes("--live");
  if (live && !configured()) throw new Error("Set GROQ_API_KEY");
  for await (const line of createInterface({ input: process.stdin })) {
    const { answer, topic, level } = JSON.parse(line);
    const s = create("eval", "Advanced", Date.now());
    s.current = question(s.plan, topic);
    s.state = "thinking";
    s.turns.push({ question: s.current, answer, source: "text" });
    const mock = {
      findings:
        level === null
          ? []
          : [
              {
                topic,
                level,
                questionId: s.current.id,
                quote: answer,
                reason: "fixture",
                drill: "fixture",
              },
            ],
    };
    try {
      const { findings, metrics } = live
        ? await assess(s, "turn", true)
        : { findings: validate(s, mock, "turn"), metrics: {} };
      const f = findings[0];
      const next = advance(s, f, Date.now());
      console.log(
        JSON.stringify({
          model: live ? model() : "fixture",
          evaluator,
          probe: next.state === "ended" ? 0 : next.current.probe,
          level: f?.level ?? null,
          quote: f?.quote,
          reason: f?.reason,
          ...metrics,
        }),
      );
    } catch (e) {
      console.log(
        JSON.stringify({
          error: e instanceof ModelError ? e.code : "invalid-response",
        }),
      );
    }
    if (live) await sleep(7500);
  }
}
void run();
