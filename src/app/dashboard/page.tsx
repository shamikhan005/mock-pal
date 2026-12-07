import Link from "next/link";
import {
  ArrowRight,
  AudioLines,
  Clock3,
  Layers3,
  LayoutDashboard,
  History,
  Mic,
} from "lucide-react";
import { Header, Waveform } from "@/components/shell";
import { required, history } from "@/server/viewer";
import { rubricScore } from "@/core/score";
export default async function Dashboard() {
  const user = await required(),
    sessions = await history(user.id);
  return (
    <>
      <Header name={user.name} />
      <main id="main" className="wrap dashpage">
        <div className="dashboard-label">
          <LayoutDashboard size={16} aria-hidden="true" />
          Practice dashboard
        </div>
        <h1>
          Welcome back, <em>{user.name.split(" ")[0]}.</em>
        </h1>
        <h2>Start an interview</h2>
        <section className="track-card">
          <div>
            <div className="track-meta">
              <Mic size={16} /> Voice interview
            </div>
            <h3>System design</h3>
            <p>
              Design an AI support assistant. Talk through access control,
              retrieval quality, latency and missing evidence.
            </p>
            <div className="row meta">
              <span>
                <Clock3 />
                12-minute session
              </span>
              <span>
                <Layers3 />4 objectives
              </span>
            </div>
            <Link href="/setup" className="btn bright">
              Set up interview <ArrowRight />
            </Link>
          </div>
          <div className="track-art" aria-hidden="true">
            <div>
              <AudioLines />
            </div>
            <Waveform />
          </div>
        </section>
        <section className="recent">
          <h2>Recent interviews</h2>
          {sessions.length ? (
            <div className="panel list">
              {sessions.map((s) => {
                const score =
                  s.status === "ready" ? rubricScore(s.levels) : null;
                return (
                  <Link
                    key={s.id}
                    className="row between"
                    href={"/practice/" + s.id}
                  >
                    <div>
                      <strong>
                        {s.parent
                          ? "System design · Question retry"
                          : "System design"}
                      </strong>
                      <small>
                        {new Date(s.created).toLocaleDateString("en-GB")} ·{" "}
                        {s.level}
                      </small>
                    </div>
                    <span>
                      {s.state !== "ended"
                        ? "Resume"
                        : score !== null
                          ? score + " / 100 · View report"
                          : s.status === "queued" || s.status === "running"
                            ? "Analyzing"
                            : "View session"}{" "}
                      <ArrowRight size={16} />
                    </span>
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="empty-history">
              <History />
              <div>
                <strong>Your interviews will appear here</strong>
                <p>
                  Return to a session or review your scores after you finish.
                </p>
              </div>
            </div>
          )}
        </section>
      </main>
    </>
  );
}
