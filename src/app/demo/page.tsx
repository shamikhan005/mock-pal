import { Workspace } from "@/components/workspace";
import { sample } from "@/core/sample";

export default async function Demo({
  searchParams,
}: {
  searchParams: Promise<{ review?: string }>;
}) {
  const step = (await searchParams).review ? 5 : 0;
  return <Workspace key={step} initial={sample(step)} demo />;
}
