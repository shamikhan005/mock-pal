import { handle, json } from "@/server/http";
import { converse, verifyHeader } from "@/server/voice";
export async function POST(r: Request) {
  return handle(async () => converse(verifyHeader(r), await json(r, 200000)));
}
