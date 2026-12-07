import { handle, json, owner } from "@/server/http";
import { begin, seed } from "@/server/service";
export async function POST(r: Request) {
  return handle(async () =>
    begin((await owner(r)).id, seed.parse(await json(r))),
  );
}
