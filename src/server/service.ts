import { z } from "zod";
import { type PoolClient } from "pg";
import {
  advance,
  create,
  finish,
  speechIntent,
  type Interview,
} from "../core/plan";
import { db, tx, hash, Fault, budget } from "./db";
import { assess, configured, evaluator } from "./model";

export const seed = z.strictObject({
  key: z.uuid(),
  level: z.enum(["Core", "Advanced"]),
  parent: z.uuid().optional(),
  question: z.string().max(40).optional(),
});
export const command = z
  .strictObject({
    type: z.enum(["answer", "skip", "finish", "text", "retry", "start"]),
    expected: z.int().nonnegative(),
    question: z.string().max(40),
    key: z.uuid(),
    answer: z
      .string()
      .trim()
      .min(1)
      .max(1600)
      .refine((s) => !s.includes("\u0000"))
      .optional(),
  })
  .refine((v) => (v.type === "answer") === !!v.answer);

export async function read(
  owner: string,
  id: string,
  c?: PoolClient,
): Promise<Interview> {
  if (!z.uuid().safeParse(id).success)
    throw new Fault(404, "Interview not found.");
  const { rows } = await (c ?? db()).query(
    "SELECT body FROM practice.interviews WHERE owner=$1 AND id=$2 AND created_at>now()-interval '30 days'" +
      (c ? " FOR UPDATE" : ""),
    [owner, id],
  );
  if (!rows.length) throw new Fault(404, "Interview not found.");
  return rows[0].body;
}
export async function begin(owner: string, input: z.infer<typeof seed>) {
  const id = input.key;
  return tx(async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [id]);
    const existing = await c.query(
      "SELECT digest FROM practice.receipts WHERE interview=$1 AND key='create'",
      [id],
    );
    const digest = hash(JSON.stringify(input));
    if (existing.rowCount) {
      const s = await read(owner, id, c);
      if (existing.rows[0].digest !== digest)
        throw new Fault(409, "Conflicting request.");
      return s;
    }
    const parent = input.parent
      ? await read(owner, input.parent, c)
      : undefined;
    if (
      parent &&
      (parent.state !== "ended" ||
        !parent.turns.some((t) => t.question.id === input.question))
    )
      throw new Fault(400, "Select a completed question.");
    await budget(c, "practice:" + owner, 25);
    const s = create(id, input.level, Date.now(), parent, input.question);
    await c.query(
      "INSERT INTO practice.interviews(id,owner,body) VALUES ($1,$2,$3)",
      [id, owner, s],
    );
    await c.query("INSERT INTO practice.receipts VALUES ($1,'create',$2,0)", [
      id,
      digest,
    ]);
    return s;
  });
}

export async function revoke(c: PoolClient, id: string) {
  await c.query(
    "UPDATE practice.calls SET revoked=true,cleanup_at=now() WHERE interview=$1 AND NOT revoked",
    [id],
  );
}
export function fingerprint(s: Interview) {
  // JSONB key order can change on round trip. Use an ordered projection.
  return hash(
    JSON.stringify([
      s.plan.version,
      s.level,
      s.turns.map((t) => [t.question.id, t.question.text, t.answer, t.source]),
    ]),
  );
}
export async function save(c: PoolClient, s: Interview, delayMs = 0) {
  const status = s.report?.status;
  const due =
    s.state === "thinking"
      ? Date.now() + 15000
      : s.state === "active"
        ? Date.parse(s.deadline!)
        : status === "queued"
          ? Date.now() + delayMs
          : status === "running"
            ? Date.now() + 60000
            : undefined;
  if (s.state === "ended" && s.voice) {
    await revoke(c, s.id);
    s.voice = false;
  }
  await c.query(
    "UPDATE practice.interviews SET body=$2,due=$3,evidence_hash=$4,evaluator=$5 WHERE id=$1",
    [
      s.id,
      s,
      due ? new Date(due) : null,
      s.ended ? fingerprint(s) : null,
      s.ended ? evaluator : null,
    ],
  );
  return s;
}

type Cmd = z.infer<typeof command>;
export async function apply(
  owner: string,
  id: string,
  input: Cmd,
  call?: string,
) {
  const key = input.key,
    digest = hash(JSON.stringify(input));
  const reserved = await tx(async (c) => {
    let s = await read(owner, id, c);
    if (
      call &&
      !(
        await c.query(
          "SELECT 1 FROM practice.calls WHERE id=$1 AND interview=$2 AND NOT revoked AND expires>now()",
          [call, id],
        )
      ).rowCount
    )
      throw new Fault(403, "Call expired.");
    const seen = await c.query(
      "SELECT digest FROM practice.receipts WHERE interview=$1 AND key=$2",
      [id, key],
    );
    if (seen.rowCount) {
      if (seen.rows[0].digest !== digest)
        throw new Fault(409, "Request key already used.");
      return { s };
    }
    const { type } = input,
      now = Date.now();
    // A finish always wins, even if an answer was just committed in another tab.
    if (type === "finish") {
      if (s.state === "ended") return { s };
      s = finish(s, now);
    } else if (type === "text" && s.state !== "ended") {
      await revoke(c, id);
      if (s.state === "thinking") s = advance(s, undefined, now);
      s = { ...s, version: s.version + 1, voice: false };
    } else {
      if (input.expected !== s.version || input.question !== s.current.id)
        throw new Fault(
          409,
          "Session updated. Review the current question and try again.",
        );
      if (
        type === "retry" &&
        s.report &&
        ["offline", "failed"].includes(s.report.status)
      ) {
        if (!configured())
          throw new Fault(
            409,
            "Add GROQ_API_KEY and restart the app and worker to enable coaching.",
          );
        await budget(c, "retry:" + id, 4);
        s = {
          ...s,
          version: s.version + 1,
          report: { status: "queued", findings: [] },
        };
        await c.query("UPDATE practice.interviews SET failures=0 WHERE id=$1", [
          id,
        ]);
      } else if (type === "start" && s.state === "ready") {
        s = {
          ...s,
          state: "active",
          version: s.version + 1,
          deadline: new Date(now + 720000).toISOString(),
        };
      } else if (
        (type === "answer" || type === "skip") &&
        s.state === "active" &&
        !!call === !!s.voice
      ) {
        const intent = input.answer ? speechIntent(input.answer) : "answer";
        if (intent === "finish" || Date.parse(s.deadline!) <= now)
          s = finish(s, now);
        else {
          if (intent !== "answer")
            throw new Fault(
              400,
              "Use End to finish, or respond to the question above.",
            );
          s = {
            ...s,
            note: undefined,
            state: "thinking",
            version: s.version + 1,
            turns: [
              ...s.turns,
              {
                question: s.current,
                answer: input.answer || "",
                source: call ? "voice" : type === "skip" ? "skip" : "text",
              },
            ],
          };
          if (
            !input.answer ||
            s.parent ||
            !configured() ||
            s.current.probe === 2
          )
            s = advance(s, undefined, now);
        }
      } else
        throw new Fault(
          409,
          "Action unavailable. Refresh to see the latest session.",
        );
    }
    await c.query("INSERT INTO practice.receipts VALUES ($1,$2,$3,$4)", [
      id,
      key,
      digest,
      s.version,
    ]);
    return { s: await save(c, s), resolve: s.state === "thinking" };
  });
  if (!reserved.resolve) return reserved.s;
  const snapshot = reserved.s;
  const result = await assess(snapshot, "turn").catch(() => null);
  return tx(async (c) => {
    const s = await read(owner, id, c);
    if (s.version !== snapshot.version || s.state !== "thinking") return s;
    const f = result?.findings[0];
    const next = advance(s, f, Date.now());
    next.note = !result
      ? "Live analysis unavailable. Continuing with the prepared questions."
      : f && next.current.probe
        ? "Why this follow-up? " + f.reason
        : undefined;
    return save(c, next);
  });
}

export async function remove(owner: string, id: string) {
  await tx(async (c) => {
    await read(owner, id, c);
    await revoke(c, id);
    await c.query("DELETE FROM practice.interviews WHERE id=$1", [id]);
  });
  return { ok: true };
}
