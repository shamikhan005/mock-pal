import Link from "next/link";
import { AudioLines, ArrowRight, UserRound } from "lucide-react";

export function Brand() {
  return (
    <Link href="/" className="brand" aria-label="MockPal home">
      <span>
        <AudioLines size={23} />
      </span>
      MockPal
    </Link>
  );
}
export function Header({ name }: { name?: string }) {
  return (
    <header className="mast">
      <div className="wrap row between">
        <Brand />
        <nav aria-label="Main navigation" className="row">
          {name ? (
            <>
              <Link href="/dashboard">Dashboard</Link>
              <Link href="/account" className="btn outline">
                <UserRound />
                {name.split(" ")[0]}
              </Link>
            </>
          ) : (
            <>
              <Link className="nav-section" href="/#how-it-works">
                How it works
              </Link>
              <Link href="/login">Sign in</Link>
              <Link className="btn primary" href="/login?mode=signup">
                Get started <ArrowRight />
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
export function Waveform() {
  const bars = [
    6, 12, 9, 19, 14, 29, 23, 15, 35, 24, 12, 18, 32, 22, 15, 8, 17, 27, 33, 19,
    13, 24, 17, 9, 5,
  ];
  return (
    <span aria-hidden="true" className="waveform">
      {bars.map((height, i) => (
        <i key={i} style={{ height }} />
      ))}
    </span>
  );
}
