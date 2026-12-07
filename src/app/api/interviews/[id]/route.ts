import { handle, owner } from "@/server/http";
import { read, remove } from "@/server/service";
type Params = { params: Promise<{ id: string }> };
export async function GET(r: Request, { params }: Params) {
  return handle(async () => read((await owner(r)).id, (await params).id));
}
export async function DELETE(r: Request, { params }: Params) {
  return handle(async () => remove((await owner(r)).id, (await params).id));
}
