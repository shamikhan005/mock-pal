import { randomUUID } from "node:crypto";
import { z } from "zod";
import { type Interview, finish, speechIntent } from "../core/plan";
import { hash, Fault, tx, budget, db } from "./db";
import { read, save, apply, revoke } from "./service";
import { token, trusted } from "./voice-token";

export const voiceEnabled = () =>
  !!(
    process.env.VAPI_PUBLIC_KEY &&
    process.env.VAPI_CALLBACK_URL?.startsWith("https://") &&
    process.env.VOICE_ENABLED === "true"
  );
export const voiceLimit = () =>
  Math.max(
    15,
    Math.min(720, Math.floor(Number(process.env.VOICE_SECONDS) || 300)),
  );
function urlAllowed(value: string, domain: string) {
  try {
    const u = new URL(value);
    return (
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      !u.port &&
      u.hostname.endsWith("." + domain)
    );
  } catch {
    return false;
  }
}

export function assistant(s: Interview, credential: string, seconds: number) {
  const url = new URL(process.env.VAPI_CALLBACK_URL!).origin + "/api/voice";
  const headers = { "X-Mockpal-Token": credential };
  return {
    firstMessage: s.current.text,
    firstMessageMode: "assistant-speaks-first",
    firstMessageInterruptionsEnabled: false,
    voice: { provider: "vapi", voiceId: "Clara" },
    transcriber: { provider: "deepgram", model: "nova-2", language: "en" },
    model: {
      provider: "custom-llm",
      model: "mockpal",
      url,
      headers,
      metadataSendMode: "variable",
      messages: [{ role: "system", content: "Interview practice." }],
    },
    server: { url: url + "/events", headers },
    serverMessages: ["status-update"],
    clientMessages: ["transcript", "speech-update", "status-update"],
    artifactPlan: {
      recordingEnabled: false,
      videoRecordingEnabled: false,
      loggingEnabled: false,
      transcriptPlan: { enabled: false },
    },
    analysisPlan: {
      summaryPlan: { enabled: false },
      successEvaluationPlan: { enabled: false },
    },
    silenceTimeoutSeconds: 45,
    maxDurationSeconds: seconds,
  };
}
export async function dial(owner: string, id: string, expected: number) {
  if (!voiceEnabled()) throw new Fault(503, "Voice is disabled.");
  const key = randomUUID(),
    credential = token();
  const { s, seconds } = await tx(async (c) => {
    const s = await read(owner, id, c);
    if (s.version !== expected || s.state !== "active" || s.voice)
      throw new Fault(409, "Refresh before connecting.");
    const seconds = Math.min(
      voiceLimit(),
      Math.floor((Date.parse(s.deadline!) - Date.now()) / 1000),
    );
    if (seconds < 15) throw new Fault(409, "Too little time to start a call.");
    await budget(
      c,
      "voice-seconds",
      Math.min(3600, Number(process.env.VOICE_DAILY_SECONDS) || 1200),
      86400,
      seconds,
    );
    if (
      (
        await c.query(
          "SELECT 1 FROM practice.calls WHERE NOT revoked AND expires>now()",
        )
      ).rowCount
    )
      throw new Fault(429, "Another call is active.");
    await c.query(
      "INSERT INTO practice.calls(id,interview,token_hash,expires) VALUES($1,$2,$3,$4)",
      [key, id, hash(credential), new Date(Date.now() + (seconds + 20) * 1000)],
    );
    return {
      s: await save(c, { ...s, version: s.version + 1, voice: true }),
      seconds,
    };
  });
  try {
    const res = await fetch("https://api.vapi.ai/call/web", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + process.env.VAPI_PUBLIC_KEY,
      },
      redirect: "error",
      signal: AbortSignal.timeout(18000),
      body: JSON.stringify({ assistant: assistant(s, credential, seconds) }),
    });
    if (!res.ok) {
      console.warn("Vapi create", res.status);
      throw new Fault(
        502,
        "Vapi could not connect. Check the account, callback URL and credit balance.",
      );
    }
    const data = await res.json(),
      call = z.uuid().parse(data.id),
      url = data.webCallUrl || data.transport?.callUrl;
    const control = data.monitor?.controlUrl;
    const bound = await db().query(
      "UPDATE practice.calls SET call_id=$2,control=$3,cleanup_at=CASE WHEN revoked THEN now() ELSE NULL END WHERE id=$1 RETURNING revoked",
      [key, call, control && urlAllowed(control, "vapi.ai") ? control : null],
    );
    if (bound.rows[0]?.revoked !== false || !urlAllowed(url, "daily.co"))
      throw new Fault(502, "Call unavailable.");
    return {
      id: call,
      webCallUrl: url,
      transport: { callToken: data.transport?.callToken },
    };
  } catch (e) {
    await detach(key);
    throw e;
  }
}

type Call = {
  id: string;
  owner: string;
  interview: string;
  last_position: number;
  last_digest: string;
  reply?: string;
};
export function verifyHeader(r: Request) {
  const value = r.headers.get("x-mockpal-token") || "";
  if (!voiceEnabled() || !trusted(value)) throw new Fault(403, "Unauthorized.");
  return hash(value);
}
async function binding(digest: string, id: string): Promise<Call> {
  const { rows } = await db().query<Call>(
    `SELECT a.id,i.owner,a.interview,a.last_position,a.last_digest,a.reply FROM practice.calls a JOIN practice.interviews i ON i.id=a.interview
 WHERE a.call_id=$1 AND a.token_hash=$2 AND NOT a.revoked AND a.expires>now()`,
    [id, digest],
  );
  if (!rows.length) throw new Fault(403, "Call not linked.");
  return rows[0];
}

const callId = z.object({ id: z.uuid() });
export async function event(digest: string, raw: unknown) {
  const { message } = z
    .object({
      message: z.object({
        type: z.literal("status-update"),
        call: callId,
        status: z.string(),
        endedReason: z.string().optional(),
      }),
    })
    .parse(raw);
  if (message.status === "ended") {
    const row = (
      await db().query(
        "UPDATE practice.calls SET control=NULL,cleanup_at=NULL WHERE token_hash=$1 AND call_id=$2 RETURNING id",
        [digest, message.call.id],
      )
    ).rows[0];
    if (!row) throw new Fault(403, "Call not linked.");
    const completed = [
      "exceeded-max-duration",
      "assistant-ended-call",
      "assistant-ended-call-after-message-spoken",
    ].includes(message.endedReason ?? "");
    await detach(row.id, completed);
  } else await binding(digest, message.call.id);
  return { ok: true };
}
const payload = z.object({
  call: callId,
  stream: z.boolean().optional(),
  messages: z
    .array(z.object({ role: z.string(), content: z.unknown() }))
    .max(140),
});
const normalized = (t: string) =>
  t
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\b1\b/g, "one")
    .replace(/\b3\b/g, "three")
    .replace(/[^a-z0-9]+/g, "")
    // Observed Vapi transcriptions elide the repeated possessive or final plural.
    .replace(
      /outofanother(?:companys)?answers?$/,
      "outofanothercompanysanswers",
    );
const confirm =
  "Would you like to finish? Say end the interview to finish, or repeat to continue.";
export function aligned(
  messages: z.infer<typeof payload>["messages"],
  question: string,
) {
  const last = messages.at(-1);
  if (last?.role !== "user" || typeof last.content !== "string") return;
  const answer = last.content.trim();
  if (!answer || answer.length > 1600 || answer.includes("\u0000")) return;
  const intent = speechIntent(answer);
  const prev = messages.at(-2);
  if (intent === "finish" || intent === "confirm" || intent === "repeat")
    return { answer, intent };
  if (
    prev?.role !== "assistant" ||
    typeof prev.content !== "string" ||
    normalized(prev.content) !== normalized(question)
  )
    return;
  return { answer, intent };
}

export async function converse(digest: string, raw: unknown) {
  const input = payload.parse(raw);
  const b = await binding(digest, input.call.id);
  let s = await read(b.owner, b.interview);
  const position = input.messages.filter((m) => m.role === "user").length;
  const mark = hash(
    JSON.stringify(input.messages.map((m) => [m.role, m.content])),
  );
  if (position <= b.last_position)
    return completion(
      position === b.last_position && mark === b.last_digest && b.reply
        ? b.reply
        : s.current.text,
      input.stream,
    );
  const candidate = aligned(input.messages, s.current.text);
  if (
    candidate &&
    (candidate.intent === "answer" || candidate.intent === "finish")
  ) {
    try {
      s = await apply(
        b.owner,
        b.interview,
        {
          type: candidate.intent === "finish" ? "finish" : "answer",
          key: b.id + ":" + position,
          expected: s.version,
          question: s.current.id,
          answer: candidate.answer,
        },
        b.id,
      );
    } catch (e) {
      if (!(e instanceof Fault && e.status === 409)) throw e;
      s = await read(b.owner, b.interview);
    }
  }
  if (s.state === "thinking") throw new Fault(503, "Turn pending.");
  const reply =
    s.state === "ended"
      ? "Your interview is complete. Thank you."
      : candidate?.intent === "confirm"
        ? confirm
        : s.current.text;
  await db().query(
    "UPDATE practice.calls SET last_position=$2,last_digest=$3,reply=$4 WHERE id=$1 AND last_position<$2",
    [b.id, position, mark, reply],
  );
  console.info(
    "Voice turn",
    position,
    candidate?.intent || "repeat",
    s.version,
  );
  return completion(reply, input.stream);
}

function completion(content: string, stream = true) {
  const base = {
    id: "chatcmpl-" + randomUUID(),
    model: "mockpal",
    created: Math.floor(Date.now() / 1000),
  };
  if (!stream)
    return Response.json({
      ...base,
      object: "chat.completion",
      choices: [
        {
          index: 0,
          message: { role: "assistant", content },
          finish_reason: "stop",
        },
      ],
    });
  const data = [
    { delta: { role: "assistant", content }, finish_reason: null },
    { delta: {}, finish_reason: "stop" },
  ]
    .map(
      (c) =>
        "data: " +
        JSON.stringify({
          ...base,
          object: "chat.completion.chunk",
          choices: [{ index: 0, ...c }],
        }) +
        "\n\n",
    )
    .join("");
  return new Response(data + "data: [DONE]\n\n", {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store",
    },
  });
}

async function detach(key: string, completed = false) {
  await tx(async (c) => {
    const row = (
      await c.query(
        `SELECT i.body FROM practice.interviews i JOIN practice.calls a ON i.id=a.interview WHERE a.id=$1 AND NOT a.revoked FOR UPDATE OF i`,
        [key],
      )
    ).rows[0];
    if (!row) return;
    const s: Interview = row.body;
    if (
      !(
        await c.query(
          "SELECT 1 FROM practice.calls WHERE id=$1 AND NOT revoked",
          [key],
        )
      ).rowCount
    )
      return;
    await revoke(c, s.id);
    if (s.voice && completed) {
      await save(c, finish({ ...s, voice: false }, Date.now()));
      return;
    }
    if (s.voice)
      await save(c, {
        ...s,
        version: s.version + 1,
        voice: false,
        note: "Voice disconnected. Continue in text or reconnect.",
      });
  });
}
export async function cleanCalls() {
  const expired = (
    await db().query(
      "SELECT id FROM practice.calls WHERE expires<now() AND NOT revoked AND interview IS NOT NULL",
    )
  ).rows;
  for (const row of expired) await detach(row.id);
  const claim = await db()
    .query(`UPDATE practice.calls SET cleanup_at=now()+interval '15 seconds'
 WHERE id=(SELECT id FROM practice.calls WHERE revoked AND control IS NOT NULL AND cleanup_at<=now() AND expires>now() LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING id,control,call_id`);
  for (const row of claim.rows) {
    if (!urlAllowed(row.control, "vapi.ai")) continue;
    const r = await fetch(row.control, {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      body: '{"type":"end-call"}',
      signal: AbortSignal.timeout(5000),
    }).catch(() => null);
    let closed = !!r && (r.ok || [404, 410].includes(r.status));
    if (!closed && process.env.VAPI_API_KEY) {
      // Control URLs can disappear when the browser leaves first.
      const status = await fetch("https://api.vapi.ai/call/" + row.call_id, {
        redirect: "error",
        headers: { Authorization: "Bearer " + process.env.VAPI_API_KEY },
        signal: AbortSignal.timeout(5000),
      }).catch(() => null);
      if (status?.ok) closed = (await status.json()).status === "ended";
    }
    if (!closed)
      console.warn(
        "Call control unavailable. Retrying until the call deadline.",
      );
    if (closed)
      await db().query(
        "UPDATE practice.calls SET control=NULL,cleanup_at=NULL WHERE id=$1",
        [row.id],
      );
  }
  await db().query(
    "DELETE FROM practice.calls WHERE expires<now()-interval '2 minutes'",
  );
}
