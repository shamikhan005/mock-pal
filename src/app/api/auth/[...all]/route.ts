import { auth } from "@/server/auth";
import { handle, json, sameOrigin } from "@/server/http";
import { budget, Fault, tx } from "@/server/db";
import { z } from "zod";

export async function POST(r: Request) {
  return handle(async () => {
    sameOrigin(r);
    const path = new URL(r.url).pathname.slice("/api/auth/".length);
    const creds = z.strictObject({
      email: z.email().max(254),
      password: z.string().min(1).max(128),
    });
    const schema =
      path === "sign-up/email"
        ? creds.extend({ name: z.string().trim().min(1).max(50) })
        : path === "sign-in/email"
          ? creds
          : path === "sign-out"
            ? z.strictObject({})
            : null;
    if (!schema) throw new Fault(404, "Unknown action.");
    const input = schema.parse(await json(r));
    if ("email" in input)
      await tx(async (c) => {
        await budget(c, "auth", 50, 60);
        await budget(c, "login:" + String(input.email).toLowerCase(), 10, 300);
      });
    const response = await auth().handler(
      new Request(r.url, {
        headers: r.headers,
        method: "POST",
        body: JSON.stringify(input),
      }),
    );
    if (!response.ok)
      throw new Fault(
        response.status >= 500 ? 503 : response.status,
        path === "sign-up/email"
          ? "Could not register. Check your details or sign in."
          : "Sign-in failed. Check your credentials or retry later.",
      );
    const headers = new Headers({ "Cache-Control": "no-store" });
    for (const cookie of response.headers.getSetCookie())
      headers.append("Set-Cookie", cookie);
    return Response.json({ ok: true }, { headers });
  });
}
