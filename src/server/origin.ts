export const appOrigin = () =>
  new URL(process.env.APP_URL || "http://localhost:3000").origin;

const loopback = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function trustedBrowserOrigin(request: Request): string | undefined {
  const raw = request.headers.get("origin");
  if (!raw) return;
  const configured = new URL(appOrigin());
  if (raw === configured.origin) return raw;
  try {
    const browser = new URL(raw);
    const destination = new URL(request.url);
    const host = request.headers.get("host") || destination.host;
    // Next can normalize a loopback hostname in request.url. The browser must
    // still have addressed this exact host and port, and the listener must be local.
    if (
      raw === browser.origin &&
      loopback.has(configured.hostname) &&
      loopback.has(browser.hostname) &&
      loopback.has(destination.hostname) &&
      browser.host === host &&
      browser.port === destination.port &&
      browser.protocol === destination.protocol &&
      browser.protocol === configured.protocol
    )
      return raw;
  } catch {
    return;
  }
}
