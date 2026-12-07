import { advance, finish, type Interview, type Report } from "../core/plan";
import { assess, configured, ModelError } from "./model";
import { save, fingerprint } from "./service";
import { db, tx } from "./db";

type Run = { body: Interview; evidence_hash: string; failures: number };
export async function tick(
  score: typeof assess = assess,
  enabled = configured(),
) {
  const claimed = await tx(async (c) => {
    const row = (
      await c.query<Run>(
        "SELECT body,evidence_hash,failures FROM practice.interviews WHERE due<=now() ORDER BY due FOR UPDATE SKIP LOCKED LIMIT 1",
      )
    ).rows[0];
    if (!row) return false;
    const s = row.body;
    if (s.state === "thinking") {
      const next = advance(s, undefined, Date.now());
      await save(c, {
        ...next,
        note: "Recovered your saved answer. Continuing with the prepared questions.",
      });
      return true;
    }
    if (s.state === "active") {
      await save(c, finish(s, Date.now()));
      return true;
    }
    if (!enabled || row.failures >= 3 || fingerprint(s) !== row.evidence_hash) {
      await save(c, {
        ...s,
        version: s.version + 1,
        report: { status: enabled ? "failed" : "offline", findings: [] },
      });
      return true;
    }
    const snapshot = await save(c, {
      ...s,
      version: s.version + 1,
      report: { status: "running", findings: [] },
    });
    await c.query(
      "UPDATE practice.interviews SET failures=failures+1 WHERE id=$1",
      [s.id],
    );
    return { ...row, body: snapshot };
  });
  if (typeof claimed === "boolean") return claimed;
  let report: Report,
    delay = 5000;
  try {
    const { findings, model } = await score(claimed.body, "report");
    report = {
      status: findings.length ? "ready" : "insufficient",
      findings,
      model,
    };
  } catch (e) {
    const fatal =
      e instanceof ModelError &&
      ["http-400", "http-401", "http-403", "http-404", "http-413"].includes(
        e.code,
      );
    delay = e instanceof ModelError ? e.after : 5000 * 2 ** claimed.failures;
    report = {
      status: fatal || claimed.failures >= 2 ? "failed" : "queued",
      findings: [],
      error:
        "Could not verify AI feedback. Check provider access or retry later.",
    };
  }
  await tx(async (c) => {
    const row = (
      await c.query<Run>(
        "SELECT body,evidence_hash FROM practice.interviews WHERE id=$1 FOR UPDATE",
        [claimed.body.id],
      )
    ).rows[0];
    if (
      !row ||
      row.body.version !== claimed.body.version ||
      row.evidence_hash !== claimed.evidence_hash ||
      fingerprint(row.body) !== claimed.evidence_hash
    )
      return;
    await save(
      c,
      { ...row.body, version: row.body.version + 1, report },
      delay,
    );
  });
  return true;
}

export async function sweep() {
  await db().query(`DELETE FROM practice.buckets WHERE expires<now();
 DELETE FROM practice.sessions WHERE expires_at<now();
 DELETE FROM practice.interviews WHERE created_at<=now()-interval '30 days';`);
}
