import { loadEnvConfig } from "@next/env";
import { db } from "../src/server/db";
import { tick, sweep } from "../src/server/jobs";
import { cleanCalls } from "../src/server/voice";
import { setTimeout as sleep } from "node:timers/promises";
loadEnvConfig(process.cwd());
let stop = false;
for (const signal of ["SIGTERM", "SIGINT"])
  process.on(signal, () => {
    stop = true;
  });
async function loop(work: () => Promise<unknown>, delay: number) {
  while (!stop) {
    try {
      if (!(await work())) await sleep(delay);
    } catch {
      console.error("Worker task failed. Check database and migration.");
      await sleep(5000);
    }
  }
}
async function run() {
  let last = 0;
  await Promise.all([
    loop(tick, 2000),
    loop(async () => {
      if (Date.now() - last > 3600000) {
        await sweep();
        last = Date.now();
      }
      await cleanCalls();
    }, 3000),
  ]);
  await db().end();
}
void run();
