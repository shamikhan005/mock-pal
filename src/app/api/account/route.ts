import { handle, owner } from "@/server/http";
import { tx } from "@/server/db";

export async function DELETE(r: Request) {
  return handle(async () => {
    const user = await owner(r);
    await tx(async (c) => {
      await c.query(
        "UPDATE practice.calls SET revoked=true,cleanup_at=now() WHERE interview IN (SELECT id FROM practice.interviews WHERE owner=$1)",
        [user.id],
      );
      await c.query("DELETE FROM practice.users WHERE id=$1", [user.id]);
    });
    return { ok: true };
  });
}
