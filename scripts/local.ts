import { loadEnvConfig } from "@next/env";
import { spawn, type ChildProcess } from "node:child_process";
import { createInterface } from "node:readline";
import { existsSync } from "node:fs";
import { createServer } from "node:net";
loadEnvConfig(process.cwd());
const children: ChildProcess[] = [];
let stopping = false;
function stop(code: number) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const p of children.reverse()) p.kill("SIGTERM");
  const timer = setTimeout(() => {
    for (const p of children) p.kill("SIGKILL");
    process.exit(code);
  }, 6000);
  timer.unref();
}
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => stop(0));
function start(bin: string, args: string[], quiet = false) {
  const child = spawn(bin, args, {
    stdio: quiet ? ["ignore", "pipe", "pipe"] : "inherit",
    windowsHide: true,
  });
  children.push(child);
  child.on("error", () => {
    console.error("Could not launch", bin);
    stop(1);
  });
  child.on("exit", () => {
    if (!stopping) {
      console.error("A local process exited. Check the configuration.");
      stop(1);
    }
  });
  return child;
}
function available(port: number) {
  return new Promise<void>((resolve, reject) => {
    const srv = createServer();
    srv.once("error", () =>
      reject(new Error("Port " + port + " is already in use.")),
    );
    srv.listen(port, "127.0.0.1", () => srv.close(() => resolve()));
  });
}
async function tunnel() {
  await available(4319);
  const relay = start(
    process.execPath,
    ["--import", "tsx", "scripts/relay.ts"],
    true,
  );
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("Relay did not start.")),
      12000,
    );
    relay.stdout!.once("data", () => {
      clearTimeout(timer);
      relay.stdout!.resume();
      resolve();
    });
  });
  const ngrok = start(
    "ngrok",
    [
      "http",
      "http://127.0.0.1:4319",
      "--inspect=false",
      "--log=stdout",
      "--log-format=json",
    ],
    true,
  );
  ngrok.stderr?.resume();
  return new Promise<string>((resolve, reject) => {
    const timer = setTimeout(
      () =>
        reject(
          new Error(
            "Tunnel unavailable. Check ngrok authentication or use text mode.",
          ),
        ),
      20000,
    );
    createInterface({ input: ngrok.stdout! }).on("line", (line) => {
      try {
        const event = JSON.parse(line);
        if (
          event.msg === "started tunnel" &&
          event.url?.startsWith("https://")
        ) {
          clearTimeout(timer);
          resolve(new URL(event.url).origin);
        }
      } catch {}
    });
  });
}
async function main() {
  const development = process.argv.includes("--dev");
  if (!development && !existsSync(".next/BUILD_ID"))
    throw new Error("Run bun run build first.");
  const url = new URL(process.env.APP_URL || "http://localhost:3000");
  if (
    !["localhost", "127.0.0.1"].includes(url.hostname) ||
    url.protocol !== "http:"
  )
    throw new Error("Set APP_URL to a local HTTP origin.");
  const port = url.port || "80";
  await available(Number(port));
  if (
    !process.argv.includes("--text") &&
    (process.argv.includes("--voice") || !!process.env.VAPI_PUBLIC_KEY)
  ) {
    if (!process.env.VAPI_PUBLIC_KEY || !process.env.BETTER_AUTH_SECRET)
      throw new Error("Set VAPI_PUBLIC_KEY and BETTER_AUTH_SECRET first.");
    process.env.VAPI_CALLBACK_URL = await tunnel();
    process.env.VOICE_ENABLED = "true";
    console.log("Voice relay enabled. Stop with Ctrl+C to close the tunnel.");
  } else process.env.VOICE_ENABLED = "false";
  if (stopping) return;
  if (process.env.DATABASE_URL)
    start(process.execPath, ["--import", "tsx", "scripts/worker.ts"]);
  start(process.execPath, [
    "node_modules/next/dist/bin/next",
    development ? "dev" : "start",
    "-H",
    "127.0.0.1",
    "-p",
    port,
  ]);
  console.log("Open", url.origin);
}
main().catch((e) => {
  console.error(e.message);
  stop(1);
});
