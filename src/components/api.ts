export class RequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
export async function api<T>(
  path: string,
  body?: unknown,
  method = body === undefined ? "GET" : "POST",
): Promise<T> {
  const r = await fetch(path, {
    method,
    cache: "no-store",
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  const d = await r.json().catch(() => null);
  if (!r.ok || !d)
    throw new RequestError(
      d?.message || "Service unavailable. Please retry.",
      r.status,
    );
  return d;
}
export const message = (err: unknown) =>
  err instanceof Error ? err.message : "Request failed. Please retry.";
