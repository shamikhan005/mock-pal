import { handle, json, owner } from "@/server/http";
import { apply, command } from "@/server/service";
export async function POST(
  r: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return handle(async () =>
    apply((await owner(r)).id, (await params).id, command.parse(await json(r))),
  );
}
