import { required } from "@/server/viewer";
import { read } from "@/server/service";
import { Fault } from "@/server/db";
import { Workspace } from "@/components/workspace";
import { configured } from "@/server/model";
import { voiceEnabled, voiceLimit } from "@/server/voice";
import { notFound } from "next/navigation";
export default async function Practice({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await required();
  const s = await read(user.id, (await params).id).catch((e) => {
    if (e instanceof Fault && e.status === 404) notFound();
    throw e;
  });
  const parent = s.parent
    ? await read(user.id, s.parent).catch(() => undefined)
    : undefined;
  return (
    <Workspace
      key={s.id}
      initial={s}
      parent={parent}
      ai={configured()}
      canSpeak={voiceEnabled() || s.voice}
      limit={voiceLimit()}
    />
  );
}
