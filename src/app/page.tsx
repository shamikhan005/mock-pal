import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Mic,
  ListChecks,
  MessagesSquare,
  Headphones,
} from "lucide-react";
import { Header, Waveform } from "@/components/shell";
import { viewer } from "@/server/viewer";

export default async function Home() {
  const user = await viewer();
  return (
    <>
      <Header name={user?.name} />
      <main id="main" className="wrap landing">
        <section className="intro-grid">
          <div className="intro-copy">
            <h1>
              Practice your next
              <br />
              SWE interview <em>out loud.</em>
            </h1>
            <p>
              Talk through a system design problem with an AI interviewer. Get
              follow-up questions, a score, and feedback grounded in what you
              said.
            </p>
            <div className="row actions">
              <Link
                className="btn primary"
                href={user ? "/dashboard" : "/login?mode=signup"}
              >
                {user ? "Open dashboard" : "Start practicing"} <ArrowRight />
              </Link>
              <Link className="textlink" href="/demo?review=1">
                View sample report <ArrowUpRight />
              </Link>
            </div>
          </div>
          <figure className="portrait">
            <Image
              src="/interview-practice.webp"
              alt="An engineer talking through a design at her laptop"
              fill
              sizes="(max-width:720px) 94vw, 48vw"
              loading="eager"
            />
            <figcaption>
              <div className="voice-dot">
                <Mic size={20} />
              </div>
              <div>
                <small>INTERVIEW PREVIEW</small>
                <strong>System design interview</strong>
              </div>
              <Waveform />
            </figcaption>
          </figure>
        </section>
        <section id="how-it-works" className="steps-section">
          <div className="row between">
            <h2>How a session works</h2>
            <Link className="textlink" href="/demo">
              Try the sample <ArrowUpRight />
            </Link>
          </div>
          <div className="process">
            {[
              {
                Icon: Headphones,
                title: "Choose your interview",
                copy: "Start with system design. Pick the depth and check your microphone.",
              },
              {
                Icon: MessagesSquare,
                title: "Think out loud",
                copy: "Explain your architecture and trade-offs. The interviewer asks where it needs more detail.",
              },
              {
                Icon: ListChecks,
                title: "Review your score",
                copy: "See how each design decision scored and retry the question you want to improve.",
              },
            ].map(({ Icon, title, copy }) => (
              <article key={title}>
                <Icon size={24} />
                <h3>{title}</h3>
                <p>{copy}</p>
              </article>
            ))}
          </div>
        </section>
      </main>
    </>
  );
}
