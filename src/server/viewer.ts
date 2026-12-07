import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "./db";
import { auth } from "./auth";

export async function viewer() {
  const h = await headers();
  if (!h.get("cookie")?.includes("better-auth.")) return;
  return (await auth().api.getSession({ headers: h }))?.user;
}
export async function required() {
  const user = await viewer();
  if (!user) redirect("/login");
  return user;
}
export async function history(id: string) {
  return (
    await db().query<{
      id: string;
      created: string;
      level: string;
      parent?: string;
      state: string;
      status: string;
      levels: { level: number }[];
    }>(
      `
 SELECT id,body->>'created' created,body->>'parent' parent,body->>'state' state,body->>'level' level,
 body->'report'->>'status' status,
 COALESCE((SELECT jsonb_agg(jsonb_build_object('level', f->'level')) FROM jsonb_array_elements(body->'report'->'findings') f),'[]'::jsonb) levels FROM practice.interviews WHERE owner=$1 AND created_at>now()-interval '30 days' ORDER BY created_at DESC LIMIT 30`,
      [id],
    )
  ).rows;
}
