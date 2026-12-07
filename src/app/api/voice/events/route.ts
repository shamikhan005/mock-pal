import { handle, json } from "@/server/http";
import { event, verifyHeader } from "@/server/voice";
export async function POST(r: Request) {
  return handle(async () => event(verifyHeader(r), await json(r, 200000)));
}
