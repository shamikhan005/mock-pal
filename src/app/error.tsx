"use client";

import Link from "next/link";
export default function Failure({ reset }: { reset: () => void }) {
  return (
    <main className="narrow panel" id="main">
      <h1>Couldn’t load practice</h1>
      <p>
        Check the database connection and try again. The scripted sample remains
        available.
      </p>
      <div className="row actions">
        <button className="btn primary" onClick={reset}>
          Try again
        </button>
        <Link href="/demo" className="btn outline">
          Open sample
        </Link>
      </div>
    </main>
  );
}
