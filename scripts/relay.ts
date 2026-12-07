import { loadEnvConfig } from "@next/env";
import { createServer } from "node:http";
import { trusted } from "../src/server/voice-token";
loadEnvConfig(process.cwd());
const allowed = ["/api/voice/events", "/api/voice/chat/completions"];
const target = new URL(process.env.APP_URL || "http://localhost:3000");
if (!["localhost", "127.0.0.1"].includes(target.hostname))
  throw new Error("Loopback required");
createServer(async (req, res) => {
  const path = req.url || "",
    token = String(req.headers["x-mockpal-token"] || "");
  if (req.method !== "POST" || !allowed.includes(path) || !trusted(token)) {
    res.writeHead(403).end();
    return;
  }
  try {
    let size = 0;
    const parts: Buffer[] = [];
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 200000) {
        res.writeHead(413).end();
        return;
      }
      parts.push(chunk);
    }
    const r = await fetch(target.origin + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Mockpal-Token": token },
      body: Buffer.concat(parts),
      redirect: "error",
      signal: AbortSignal.timeout(18000),
    });
    console.info(path, r.status);
    res
      .writeHead(r.status, {
        "Content-Type": r.headers.get("Content-Type") || "application/json",
      })
      .end(await r.text());
  } catch {
    res.writeHead(502).end();
  }
}).listen(4319, "127.0.0.1", () =>
  console.info("Authenticated voice relay listening on loopback 4319"),
);
