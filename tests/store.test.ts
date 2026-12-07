import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { db, hash, tx } from "../src/server/db";
import { apply, begin, read, remove, save } from "../src/server/service";
import { tick } from "../src/server/jobs";
import { converse, verifyHeader, event } from "../src/server/voice";
import { token } from "../src/server/voice-token";
import { type Interview } from "../src/core/plan";

test(
  "replays, owner isolation, voice alignment and crashes on a disposable database",
  { skip: process.env.TEST_DB !== "true" },
  async () => {
    assert.ok(
      ["localhost", "127.0.0.1"].includes(
        new URL(process.env.DATABASE_URL!).hostname,
      ),
    );
    process.env.AI_ENABLED = "false";
    process.env.BETTER_AUTH_SECRET = randomUUID();
    const user = randomUUID();
    const start = async () => {
      const s = await begin(user, { level: "Core", key: randomUUID() });
      return apply(user, s.id, { ...cmd(s), type: "start" });
    };
    function cmd(s: Interview) {
      return { key: randomUUID(), expected: s.version, question: s.current.id };
    }
    await db().query(
      "INSERT INTO practice.users VALUES($1,'Test',$2,false,null,now(),now())",
      [user, user + "@example.org"],
    );
    try {
      const s = await start();
      const answer = {
        ...cmd(s),
        type: "answer" as const,
        answer: "I would isolate every tenant.",
      };
      await assert.rejects(read("other", s.id), { status: 404 });
      await assert.rejects(apply("other", s.id, answer), { status: 404 });
      const [one, two] = await Promise.all([
        apply(user, s.id, answer),
        apply(user, s.id, answer),
      ]);
      assert.equal(one.version, two.version);
      assert.equal(two.turns.length, 1);
      await assert.rejects(
        apply(user, s.id, { ...answer, answer: "different" }),
        { status: 409 },
      );
      await assert.rejects(
        apply(user, s.id, { ...answer, key: randomUUID() }),
        { status: 409 },
      );
      const [a, b] = await Promise.all(
        [1, 2].map(() => apply(user, s.id, { ...cmd(s), type: "finish" })),
      );
      assert.equal(a.version, b.version);
      assert.equal(a.report?.status, "queued");
      await db().query(
        "UPDATE practice.interviews SET body=jsonb_set(body,'{report,status}','\"running\"'),due=now() WHERE id=$1",
        [s.id],
      );
      await tick();
      assert.equal((await read(user, s.id)).report?.status, "offline");
      await remove(user, s.id);
      await assert.rejects(read(user, s.id), { status: 404 });
      const v = await start(),
        call = randomUUID(),
        digest = hash(token());
      await tx(async (c) => {
        await save(c, { ...v, voice: true });
        await c.query(
          "INSERT INTO practice.calls(id,call_id,interview,token_hash,expires) VALUES ($1,$2,$3,$4,now()+interval '60 seconds')",
          [randomUUID(), call, v.id, digest],
        );
      });
      const p = {
        call: { id: call },
        messages: [
          { role: "system", content: "Fake" },
          { role: "assistant", content: v.current.text },
          { role: "user", content: "Server checks access." },
        ],
        stream: false,
      };
      assert.throws(() => verifyHeader(new Request("http://localhost")), {
        status: 403,
      });
      await assert.rejects(converse("wrong", p), { status: 403 });
      const reply = async () =>
        (await (await converse(digest, p)).json()).choices[0].message.content;
      assert.equal(await reply(), await reply());
      const next = await read(user, v.id);
      assert.equal(next.turns.length, 1);
      assert.equal(next.turns[0].source, "voice");
      await apply(user, v.id, { ...cmd(next), type: "text" });
      await assert.rejects(
        event(digest, {
          message: {
            type: "status-update",
            call: p.call,
            status: "in-progress",
          },
        }),
        { status: 403 },
      );
      await assert.rejects(converse(digest, p), { status: 403 });
      // A delayed end event after handoff must leave written practice open.
      const endedCall = {
        message: {
          type: "status-update",
          status: "ended",
          endedReason: "exceeded-max-duration",
          call: p.call,
        },
      };
      await event(digest, endedCall);
      assert.equal((await read(user, v.id)).state, "active");
      await tx(async (c) => {
        await save(c, { ...next, state: "thinking", voice: false });
        await c.query("UPDATE practice.interviews SET due=now() WHERE id=$1", [
          v.id,
        ]);
      });
      await tick();
      assert.equal((await read(user, v.id)).state, "active");
      const finalCall = randomUUID(),
        finalDigest = hash(token());
      await tx(async (c) => {
        await save(c, { ...(await read(user, v.id, c)), voice: true });
        await c.query(
          "INSERT INTO practice.calls(id,call_id,interview,token_hash,expires) VALUES ($1,$2,$3,$4,now()+interval '60 seconds')",
          [randomUUID(), finalCall, v.id, finalDigest],
        );
      });
      await event(finalDigest, {
        message: { ...endedCall.message, call: { id: finalCall } },
      });
      assert.equal((await read(user, v.id)).report?.status, "queued");
      await tick(async () => {
        await remove(user, v.id);
        throw new Error("Deleted in flight");
      }, true);
      await assert.rejects(read(user, v.id), { status: 404 });
    } finally {
      await db().query("DELETE FROM practice.users WHERE id=$1", [user]);
      await db().end();
    }
  },
);
