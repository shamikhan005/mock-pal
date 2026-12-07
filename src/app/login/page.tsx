import Image from "next/image";
import { redirect } from "next/navigation";
import { Brand, Waveform } from "@/components/shell";
import { Login } from "@/components/forms";
import { viewer } from "@/server/viewer";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string }>;
}) {
  if (await viewer()) redirect("/dashboard");
  return (
    <main id="main" className="auth-grid">
      <div className="auth-left">
        <Brand />
        <div className="auth-form">
          <Login initialSignup={(await searchParams).mode === "signup"} />
        </div>
      </div>
      <aside className="auth-photo">
        <Image src="/interview-practice.webp" alt="" fill sizes="50vw" />
        <div>
          <Waveform />
          <p>Sample interview question</p>
          <h2>Where would you enforce tenant isolation?</h2>
        </div>
      </aside>
    </main>
  );
}
