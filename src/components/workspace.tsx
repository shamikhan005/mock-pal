"use client";
import { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  ArrowLeft,
  Check,
  Clock3,
  RotateCcw,
  SkipForward,
  ChevronDown,
  Square,
  BookOpen,
  CornerDownRight,
  Quote,
} from "lucide-react";
import { type Interview, type Turn, type Finding } from "@/core/plan";
import { sample, sampleTurns } from "@/core/sample";
import { Brand } from "./shell";
import { api, message } from "./api";
import { rubricScore } from "@/core/score";
import { Voice } from "./voice";
import { DeleteConfirmation } from "./delete-confirmation";

type Command = "start" | "finish" | "answer" | "skip" | "retry" | "text";
export function Workspace({
  initial,
  demo = false,
  parent,
  canSpeak = false,
  ai = false,
  limit = 720,
}: {
  initial: Interview;
  demo?: boolean;
  parent?: Interview;
  canSpeak?: boolean;
  ai?: boolean;
  limit?: number;
}) {
  const [s, set] = useState(initial),
    [busy, setBusy] = useState(""),
    [error, setError] = useState("");
  const [draft, write] = useState({ id: "", value: "" }),
    [now, clock] = useState(0);
  const [selected, select] = useState(s.parent ? s.current.topic : 0);
  const [textMode, setTextMode] = useState(!canSpeak || demo);
  const [join, setJoin] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const path = "/api/interviews/" + s.id;
  const router = useRouter();
  const q = s.current,
    ended = s.state === "ended",
    pending = s.report?.status === "queued" || s.report?.status === "running";
  const sync = useCallback(
    (next: Interview) =>
      set((prev) => (next.version >= prev.version ? next : prev)),
    [],
  );
  const refresh = useCallback(
    async () => sync(await api<Interview>(path)),
    [path, sync],
  );
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [q.id, ended]);
  useEffect(() => {
    if (demo || (ended && !pending)) return;
    let live = true,
      timer: ReturnType<typeof setTimeout>;
    let delay = pending || s.voice || s.state === "thinking" ? 1400 : 10000;
    async function poll() {
      try {
        await refresh();
        if (live)
          setError((e) => (e.startsWith("Connection interrupted.") ? "" : e));
      } catch {
        delay = Math.min(delay * 2, 15000);
        if (live) setError("Connection interrupted. Retrying automatically.");
      }
      if (live) timer = setTimeout(poll, delay);
    }
    timer = setTimeout(poll, delay);
    const tick = setInterval(() => clock(Date.now()), 500);
    return () => {
      live = false;
      clearTimeout(timer);
      clearInterval(tick);
    };
  }, [demo, ended, pending, refresh, s.state, s.voice]);
  const remaining =
    s.deadline && now
      ? Math.max(0, Math.ceil((Date.parse(s.deadline) - now) / 1000))
      : null;
  const answer = demo
    ? sampleTurns[Math.min(s.version, 4)].answer
    : draft.id === q.id
      ? draft.value
      : "";
  async function act(fn: () => Promise<void>, label: string) {
    setError("");
    setBusy(label);
    try {
      await fn();
    } catch (e) {
      setError(message(e));
      if (!demo) await refresh().catch(() => {});
    } finally {
      setBusy((b) => (b === label ? "" : b));
    }
  }
  async function command(type: Command) {
    if (demo) {
      set(sample(type === "finish" ? 5 : s.version + 1));
      return;
    }
    if (type === "finish" || type === "text") setJoin(false);
    if (type === "text") setTextMode(true);
    await act(async () => {
      sync(
        await api<Interview>(path + "/commands", {
          type,
          key: crypto.randomUUID(),
          expected: s.version,
          question: q.id,
          ...(type === "answer" ? { answer: answer.trim() } : {}),
        }),
      );
    }, type);
  }
  async function retry(t: Turn) {
    if (demo) {
      router.push("/setup");
      return;
    }
    await act(async () => {
      const next = await api<Interview>("/api/interviews", {
        key: crypto.randomUUID(),
        level: s.level,
        parent: s.id,
        question: t.question.id,
      });
      router.push("/practice/" + next.id);
    }, "create");
  }
  const criteria = s.plan.criteria,
    topics = criteria
      .map((_, i) => i)
      .filter((i) => !s.parent || i === q.topic);
  const score =
    s.report?.status === "ready" ? rubricScore(s.report.findings) : null;
  const finding = s.report?.findings.find((f) => f.topic === selected);
  const relevant = s.turns.filter((t) => t.question.topic === selected);
  const earlier = parent?.report?.findings.find((f) => f.topic === selected);
  const priority = s.report?.findings
    .slice()
    .sort((a, b) => a.level - b.level)[0];
  const previous = parent?.turns.find((t) => t.question.id === q.id);
  return (
    <div className={ended ? "review" : "room"}>
      <header>
        <div className="wrap row between">
          <Brand />
          <div className="row">
            {demo && <span className="badge">Scripted sample</span>}
            {!ended && !demo && remaining !== null && (
              <span className="clock">
                <Clock3 size={17} /> {Math.floor(remaining / 60)}:
                {String(remaining % 60).padStart(2, "0")}
              </span>
            )}
            {ended ? (
              <Link href={demo ? "/" : "/dashboard"} className="textlink">
                <ArrowLeft /> {demo ? "Home" : "Dashboard"}
              </Link>
            ) : (
              <button
                disabled={busy === "finish"}
                className="btn outline"
                onClick={() => command("finish")}
              >
                {demo ? (
                  "View report"
                ) : (
                  <>
                    <Square size={14} /> End
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </header>
      <main id="main" className="wrap work">
        {error && (
          <div role="alert" className="alert row between">
            {error}
            <button onClick={() => setError("")}>Dismiss</button>
          </div>
        )}
        <div className="eyebrow accent">
          System design <span className="sep">/</span>{" "}
          {s.parent ? "Targeted retry" : s.level}
        </div>
        {ended ? (
          <>
            <h1 tabIndex={-1} ref={heading}>
              Practice review
            </h1>
            <p className="lead">
              {s.plan.title} · {s.turns.filter((t) => t.answer).length} answers
              ·{" "}
              {demo ? "Illustrative feedback" : s.report?.model || "Transcript"}
            </p>
            {score !== null && (
              <div className="score-banner">
                <div>
                  <span className="kicker">
                    {s.parent ? "Retry score" : "Interview score"}
                  </span>
                  <strong>
                    {score}
                    <small>/ 100</small>
                  </strong>
                </div>
                <p>
                  Average across {s.report!.findings.length} of {topics.length}{" "}
                  assessed objectives. Each objective is scored from 0 to 3.
                </p>
              </div>
            )}
            <section aria-live="polite">
              {priority && (
                <button
                  className="textlink actions"
                  onClick={() => select(priority.topic)}
                >
                  Suggested focus · {criteria[priority.topic].title}{" "}
                  <ArrowRight />
                </button>
              )}
              {pending && (
                <p className="notice">
                  Feedback {s.report?.status}. Your answers are saved. You can
                  leave and return later.
                </p>
              )}
              {s.report?.status === "insufficient" && (
                <p className="notice">
                  There’s too little evidence to assess. No score was assigned.
                </p>
              )}
              {(s.report?.status === "offline" ||
                s.report?.status === "failed") && (
                <div className="notice row between">
                  <span>
                    {s.report.error || "AI coaching is unavailable."} Your
                    transcript and practice drills are available.
                  </span>
                  <button
                    disabled={!!busy}
                    className="btn outline"
                    onClick={() => command("retry")}
                  >
                    Retry report
                  </button>
                </div>
              )}
            </section>
            <div className="split">
              <aside>
                <div className="eyebrow">Objectives</div>
                {topics.map((i) => (
                  <button
                    key={i}
                    aria-pressed={selected === i}
                    onClick={() => select(i)}
                    className="criterion row between"
                  >
                    {criteria[i].title}
                    <span>
                      {s.report?.findings.find((f) => f.topic === i)?.level ??
                        "—"}{" "}
                      / 3
                    </span>
                  </button>
                ))}
                <small>
                  Practice levels reflect the evidence in these answers. A dash
                  means unassessed.
                </small>
              </aside>
              <section className="panel detail">
                <div className="row between">
                  <h2>{criteria[selected].title}</h2>
                  <span className="badge">
                    {finding ? "Level " + finding.level + " / 3" : "Unassessed"}
                  </span>
                </div>
                {finding && <p>{finding.reason}</p>}
                <div className="drill">
                  <strong>Practice next</strong>
                  <p>{finding?.drill ?? criteria[selected].drill}</p>
                </div>
                <details>
                  <summary>
                    How this is assessed <ChevronDown />
                  </summary>
                  {criteria[selected].anchors.map((a, i) => (
                    <small key={i}>
                      {i} · {a}
                    </small>
                  ))}
                </details>
                {previous && parent && (
                  <div className="turn">
                    <Link href={"/practice/" + parent.id} className="textlink">
                      Previous attempt <ArrowRight />
                    </Link>
                    <small>
                      {earlier
                        ? "Previous objective level " +
                          earlier.level +
                          " / 3 across the original answers. This retry assesses a single response."
                        : "Original objective unassessed."}
                    </small>
                    <Evidence t={previous} finding={earlier} />
                  </div>
                )}
                <h3 className="row">
                  <Quote size={18} />{" "}
                  {previous ? "Revised answer" : "Transcript evidence"}
                </h3>
                {!relevant.length && (
                  <p>No answer recorded for this objective.</p>
                )}
                {relevant.map((t) => (
                  <div className="turn" key={t.question.id}>
                    <strong>{t.question.text}</strong>
                    <Evidence t={t} finding={finding} />
                    {!demo && (
                      <button
                        className="textlink"
                        disabled={!!busy}
                        onClick={() => retry(t)}
                      >
                        <RotateCcw />
                        Retry this question
                      </button>
                    )}
                  </div>
                ))}
              </section>
            </div>
            <div className="row between actions">
              {demo ? (
                <Link
                  href="/demo"
                  className="textlink"
                  onClick={() => {
                    set(sample(0));
                    select(0);
                  }}
                >
                  <RotateCcw />
                  Replay sample
                </Link>
              ) : (
                <DeleteConfirmation
                  label="Delete interview"
                  title="Delete this interview?"
                  description="This permanently deletes the interview, its transcript and its feedback."
                  disabled={!!busy}
                  onConfirm={() =>
                    act(async () => {
                      await api(path, undefined, "DELETE");
                      router.replace("/dashboard");
                      router.refresh();
                    }, "delete")
                  }
                />
              )}
              <Link className="btn primary" href="/setup">
                Start practice <ArrowRight />
              </Link>
            </div>
          </>
        ) : (
          <>
            <h1 className="scenario">{s.plan.title}</h1>
            <div className="split">
              <aside>
                <div className="eyebrow">Interview outline</div>
                {topics.map((i) => (
                  <div
                    key={i}
                    className={"step row " + (i === q.topic ? "current" : "")}
                  >
                    <span>{i < q.topic ? <Check size={15} /> : i + 1}</span>
                    {criteria[i].title}
                  </div>
                ))}
                <details open>
                  <summary>
                    <BookOpen /> Scenario brief <ChevronDown />
                  </summary>
                  <p>{s.plan.brief}</p>
                </details>
              </aside>
              <section className="panel detail">
                <div className="eyebrow accent">
                  {q.probe ? (
                    <>
                      <CornerDownRight size={15} /> Follow-up
                    </>
                  ) : s.parent ? (
                    "Retry"
                  ) : (
                    "Objective " + (q.topic + 1) + " of 4"
                  )}{" "}
                  <span className="sep">/</span> {criteria[q.topic].title}
                </div>
                <h2 tabIndex={-1} ref={heading} className="prompt">
                  {q.text}
                </h2>
                {(s.note || (demo && q.probe > 0)) && (
                  <small role="status">
                    {s.note ||
                      "The sample answer mentions filtering but leaves the enforcement boundary unclear."}
                  </small>
                )}
                {!demo && canSpeak && (!textMode || join || s.voice) ? (
                  <Voice
                    s={s}
                    limit={limit}
                    join={join}
                    setJoin={setJoin}
                    start={async () => {
                      if (s.state !== "ready") return s;
                      const next = await api<Interview>(path + "/commands", {
                        type: "start",
                        key: crypto.randomUUID(),
                        expected: s.version,
                        question: q.id,
                      });
                      sync(next);
                      return next;
                    }}
                    leave={async () => {
                      if (s.voice || join) await command("text");
                      else setTextMode(true);
                    }}
                    refresh={refresh}
                    error={setError}
                  />
                ) : s.state === "ready" ? (
                  <>
                    <p>
                      {s.parent
                        ? "Work through this question again."
                        : "You have 12 minutes from the moment you begin."}{" "}
                      {ai
                        ? "Answers are sent to Groq for coaching."
                        : "AI is off. You’ll get a transcript and practice drills."}{" "}
                      Saved practice expires after 30 days.
                    </p>
                    <button
                      className="btn bright"
                      disabled={!!busy}
                      onClick={() => command("start")}
                    >
                      Begin written practice <ArrowRight />
                    </button>
                  </>
                ) : (
                  <>
                    {!demo && canSpeak && (
                      <button
                        className="textlink"
                        onClick={() => setTextMode(false)}
                      >
                        Switch to voice
                      </button>
                    )}
                    {!(join || s.voice) && (
                      <>
                        <label htmlFor="answer">
                          {demo ? "Sample answer" : "Your answer"}
                        </label>
                        <textarea
                          id="answer"
                          value={answer}
                          readOnly={demo || !!busy || s.state === "thinking"}
                          maxLength={1600}
                          placeholder="Explain your approach and the trade-offs you’d make…"
                          onChange={(e) =>
                            write({ id: q.id, value: e.target.value })
                          }
                        />
                        <div className="row between actions">
                          {demo ? (
                            <small>
                              Scripted walkthrough · {s.version + 1} / 5
                            </small>
                          ) : (
                            <button
                              className="quiet"
                              disabled={!!busy || s.state === "thinking"}
                              onClick={() => command("skip")}
                            >
                              <SkipForward /> Skip
                            </button>
                          )}
                          <button
                            className="btn bright"
                            disabled={
                              !!busy || s.state === "thinking" || !answer.trim()
                            }
                            onClick={() => command("answer")}
                          >
                            {busy || s.state === "thinking"
                              ? "Working…"
                              : demo
                                ? s.version === 4
                                  ? "Review feedback"
                                  : "Continue sample"
                                : "Submit answer"}{" "}
                            <ArrowRight />
                          </button>
                        </div>
                      </>
                    )}
                  </>
                )}
                {s.turns.length > 0 && (
                  <details className="transcript">
                    <summary>
                      Saved turns ({s.turns.length}) <ChevronDown />
                    </summary>
                    {s.turns.map((t) => (
                      <div key={t.question.id} className="turn">
                        <strong>{t.question.text}</strong>
                        <p>{t.answer || "Skipped"}</p>
                      </div>
                    ))}
                  </details>
                )}
              </section>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
function Evidence({ t, finding }: { t: Turn; finding?: Finding }) {
  const pos =
    finding?.questionId === t.question.id
      ? t.answer.indexOf(finding.quote)
      : -1;
  return (
    <p>
      {finding && pos >= 0 ? (
        <>
          {t.answer.slice(0, pos)}
          <mark>{finding.quote}</mark>
          {t.answer.slice(pos + finding.quote.length)}
        </>
      ) : (
        t.answer || "Skipped"
      )}
    </p>
  );
}
