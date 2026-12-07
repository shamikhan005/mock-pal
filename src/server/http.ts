import { Fault } from "./db";
import { ZodError } from "zod";
import { auth } from "./auth";
import { trustedBrowserOrigin } from "./origin";

export async function handle(fn: () => Promise<unknown>) {
  try {
    const result = await fn();
    return result instanceof Response
      ? result
      : Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof Fault)
      return Response.json({ message: e.message }, { status: e.status });
    if (e instanceof ZodError || e instanceof SyntaxError)
      return Response.json({ message: "Invalid input." }, { status: 400 });
    console.error("Request failed", e instanceof Error ? e.name : "Unknown");
    return Response.json(
      {
        message: "Service unavailable. Check the local configuration or retry.",
      },
      { status: 503 },
    );
  }
}
export function sameOrigin(r: Request) {
  if (!trustedBrowserOrigin(r)) throw new Fault(403, "Origin rejected.");
}
export async function owner(r: Request) {
  if (r.method !== "GET") sameOrigin(r);
  const session = await auth().api.getSession({ headers: r.headers });
  if (!session) throw new Fault(401, "Please sign in again.");
  return session.user;
}
export async function json(r: Request, max = 12000): Promise<unknown> {
  if (!r.headers.get("content-type")?.startsWith("application/json"))
    throw new Fault(415, "JSON required.");
  const reader = r.body?.getReader();
  if (!reader) throw new Fault(400, "Missing body.");
  let size = 0;
  const chunks: Uint8Array[] = [];
  while (true) {
    const item = await reader.read();
    if (item.done) break;
    size += item.value.byteLength;
    if (size > max) {
      void reader.cancel();
      throw new Fault(413, "Request too large.");
    }
    chunks.push(item.value);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
