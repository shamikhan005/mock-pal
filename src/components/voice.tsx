"use client";
import { useState, useEffect, useRef } from "react";
import { Mic, MicOff, Volume2, Keyboard, AudioLines } from "lucide-react";
import type Vapi from "@vapi-ai/web";
import type { Interview } from "@/core/plan";
import { api, message } from "./api";

export function Voice({
  s,
  limit,
  join,
  setJoin,
  start,
  leave,
  refresh,
  error,
}: {
  s: Interview;
  limit: number;
  join: boolean;
  setJoin: (value: boolean) => void;
  start: () => Promise<Interview>;
  leave: () => Promise<void>;
  refresh: () => Promise<unknown>;
  error: (value: string) => void;
}) {
  const sdk = useRef<Vapi | null>(null),
    generation = useRef(0);
  const [consent, allow] = useState(false),
    [status, state] = useState(""),
    [caption, say] = useState(""),
    [muted, mute] = useState(false);
  function stop() {
    generation.current++;
    const v = sdk.current;
    sdk.current = null;
    if (v) void v.stop().catch(() => {});
  }
  useEffect(() => {
    if (join) return () => stop();
  }, [join]);
  async function mic() {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((t) => t.stop());
  }
  async function check() {
    try {
      const ctx = new AudioContext(),
        osc = ctx.createOscillator(),
        gain = ctx.createGain();
      gain.gain.value = 0.07;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.onended = () => void ctx.close();
      osc.start();
      osc.stop(ctx.currentTime + 0.3);
      await mic();
      state("Microphone available. Check that you heard a tone.");
    } catch {
      error(
        "Microphone unavailable. Check your permissions or continue in text.",
      );
    }
  }
  async function connect() {
    error("");
    setJoin(true);
    state("Connecting…");
    say("");
    mute(false);
    const run = ++generation.current;
    const current = () => run === generation.current;
    try {
      await mic();
      const { default: Client } = await import("@vapi-ai/web");
      if (!current()) return;
      const v = new Client("server-managed");
      sdk.current = v;
      const dropped = () => {
        if (!current()) return;
        stop();
        setJoin(false);
        state("Voice disconnected.");
        void refresh().catch(() => {});
      };
      v.on("call-end", dropped);
      v.on("error", () => {
        if (current()) {
          dropped();
          error("Voice connection interrupted. Switch to text to continue.");
        }
      });
      v.on("speech-start", () => {
        if (current()) state("Interviewer speaking");
      });
      v.on("speech-end", () => {
        if (current()) state("Listening");
      });
      v.on("message", (m) => {
        if (
          current() &&
          m.type === "transcript" &&
          typeof m.transcript === "string"
        )
          say(m.transcript.slice(-400));
      });
      const active = await start();
      if (!current()) return;
      const call = await api<Parameters<Vapi["reconnect"]>[0]>(
        "/api/interviews/" + s.id + "/voice",
        { consent: true, expected: active.version },
      );
      if (!current()) return;
      await v.reconnect(call, { clientSideNoiseCancellationEnabled: false });
      if (!current()) {
        await v.stop();
        return;
      }
      state("Connected");
      await refresh();
    } catch (e) {
      if (!current()) return;
      stop();
      setJoin(false);
      state("Disconnected");
      error(message(e));
      await refresh().catch(() => {});
    }
  }
  if (join || s.voice)
    return (
      <div className="voice">
        <strong role="status">
          {join
            ? muted
              ? "Microphone muted"
              : status
            : "Call open · return to text to reconnect"}
        </strong>
        {join && <p>{caption}</p>}
        <div className="row">
          {join && (
            <button
              className="btn outline"
              disabled={status === "Connecting…"}
              onClick={() => {
                sdk.current?.setMuted(!muted);
                mute(!muted);
              }}
            >
              {muted ? <MicOff /> : <Mic />}
              {muted ? "Unmute" : "Mute"}
            </button>
          )}
          <button
            className="btn outline"
            onClick={() => {
              stop();
              void leave();
            }}
          >
            <Keyboard /> Switch to text
          </button>
        </div>
        <small>
          Say “repeat” or “end the interview”. Captions are provisional until
          the answer is saved.
        </small>
      </div>
    );
  return (
    <section className="voice voice-preflight">
      <div className="mic-icon">
        <Mic />
      </div>
      <h3>Ready to talk?</h3>
      <p>Check your audio, then join your interviewer.</p>
      <small>
        Up to {limit} seconds per call. Vapi and Deepgram process your audio.
        Recording and transcript storage are requested off. Provider retention
        terms still apply. Vapi credits may be used.
      </small>
      <label className="check">
        <input
          type="checkbox"
          checked={consent}
          onChange={(e) => allow(e.target.checked)}
        />
        I agree to voice processing and call charges.
      </label>
      <div className="row">
        <button className="btn outline" onClick={check}>
          <Volume2 />
          Test audio
        </button>
        <button
          className="btn bright"
          disabled={!consent || !["ready", "active"].includes(s.state)}
          onClick={connect}
        >
          <AudioLines />
          Start voice interview
        </button>
      </div>
      <small role="status">{status}</small>
      <button className="quiet text-alternative" onClick={leave}>
        <Keyboard size={16} />
        Use written practice
      </button>
    </section>
  );
}
