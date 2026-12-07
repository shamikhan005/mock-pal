"use client";
import { useState, type FormEvent } from "react";
import { ArrowRight, LogOut } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, message } from "./api";
import { plan } from "@/core/plan";
import { DeleteConfirmation } from "./delete-confirmation";

function useTask() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return {
    busy,
    run,
    alert: error ? (
      <p role="alert" className="alert">
        {error}
      </p>
    ) : null,
  };
}
export function Login({ initialSignup = false }: { initialSignup?: boolean }) {
  const router = useRouter();
  const [signup, toggle] = useState(initialSignup);
  const { run, busy, alert } = useTask();
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = Object.fromEntries(new FormData(e.currentTarget));
    void run(async () => {
      await api(
        "/api/auth/" + (signup ? "sign-up" : "sign-in") + "/email",
        form,
      );
      router.replace("/dashboard");
      router.refresh();
    });
  }
  return (
    <>
      <h1>{signup ? "Create an account" : "Welcome back"}</h1>
      <p>
        {signup
          ? "Create a workspace for your interviews and feedback."
          : "Sign in to your interview dashboard."}
      </p>
      <form onSubmit={submit}>
        {signup && (
          <label>
            Name
            <input autoComplete="name" name="name" maxLength={50} required />
          </label>
        )}
        <label>
          Email
          <input type="email" name="email" autoComplete="email" required />
        </label>
        <label>
          Password
          <input
            type="password"
            name="password"
            autoComplete={signup ? "new-password" : "current-password"}
            minLength={signup ? 10 : 1}
            maxLength={128}
            required
          />
        </label>
        {signup && <small>Use at least 10 characters.</small>}
        {alert}
        <button className="btn primary" disabled={busy}>
          {signup ? "Create account" : "Sign in"}
          <ArrowRight />
        </button>
      </form>
      <button onClick={() => toggle(!signup)} className="textlink">
        {signup ? "Sign in instead" : "Create a practice account"}
      </button>
    </>
  );
}
export function Setup({ voice, ai }: { voice: boolean; ai: boolean }) {
  const router = useRouter();
  const { run, busy, alert } = useTask();
  const [key, setKey] = useState("");
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget),
      id = key || crypto.randomUUID();
    setKey(id);
    void run(async () => {
      await api("/api/interviews", { key: id, level: form.get("level") });
      router.push("/practice/" + id);
    });
  }
  return (
    <>
      <span className="eyebrow accent">System design · 12 min</span>
      <h1>{plan.title}</h1>
      <p>{plan.brief}</p>
      <form onSubmit={submit}>
        <label>
          Depth
          <select name="level" onChange={() => setKey("")}>
            <option>Core</option>
            <option>Advanced</option>
          </select>
        </label>
        <small>
          Advanced asks for validation and failure handling on top of the core
          design.
        </small>
        <div className="drill">
          <strong>{ai ? "Adaptive practice" : "Fixed questions"}</strong>
          <p>
            {ai
              ? "Groq processes answers to select follow-ups and write feedback."
              : "Analysis is unavailable. You can still save your answers and review the rubric."}{" "}
            {voice
              ? "Test your microphone and start speaking from the interview room."
              : "Voice is currently unavailable. You can still rehearse in writing."}
          </p>
        </div>
        <small>
          Practice expires after 30 days. You can delete it sooner. Avoid
          sharing confidential details.
        </small>
        {alert}
        <button className="btn primary" disabled={busy}>
          Enter interview room <ArrowRight />
        </button>
      </form>
      <Link href="/dashboard" className="textlink">
        Back to dashboard
      </Link>
    </>
  );
}

export function Account() {
  const router = useRouter();
  const { busy, run, alert } = useTask();
  return (
    <>
      <button
        className="textlink"
        disabled={busy}
        onClick={() =>
          run(async () => {
            await api("/api/auth/sign-out", {});
            router.replace("/");
            router.refresh();
          })
        }
      >
        <LogOut />
        Sign out
      </button>
      {alert}
      <div className="turn">
        <h3>Data and privacy</h3>
        <p>
          Practice expires after 30 days and is purged by the worker. Deleting
          your account also deletes its interviews, reports and login sessions.
        </p>
      </div>
      <DeleteConfirmation
        label="Delete practice account"
        title="Delete your practice account?"
        description="This permanently deletes your account and all your saved interviews, transcripts and feedback."
        disabled={busy}
        onConfirm={() =>
          run(async () => {
            await api("/api/account", undefined, "DELETE");
            router.replace("/");
            router.refresh();
          })
        }
      />
    </>
  );
}
