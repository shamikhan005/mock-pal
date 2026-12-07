import { handle, json, owner } from "@/server/http";
import { dial } from "@/server/voice";
import { z } from "zod";
export async function POST(
  r: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return handle(async () => {
    const user = await owner(r);
    const { expected } = z
      .strictObject({ consent: z.literal(true), expected: z.int() })
      .parse(await json(r));
    return dial(user.id, (await params).id, expected);
  });
}
