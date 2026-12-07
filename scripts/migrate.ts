import { loadEnvConfig } from "@next/env";
import { readFileSync } from "node:fs";
import { db, tx, hash } from "../src/server/db";
loadEnvConfig(process.cwd());
async function migrate() {
  const sql = readFileSync("migrations/001_practice.sql", "utf8").replace(
    /\r\n/g,
    "\n",
  );
  await tx(async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(9347182)");
    if (
      (await c.query("SELECT to_regnamespace('practice') AS name")).rows[0].name
    ) {
      const versions = await c.query(
        "SELECT version,digest FROM practice.migrations",
      );
      if (
        versions.rows.length !== 1 ||
        versions.rows[0].version !== 1 ||
        versions.rows[0].digest !== hash(sql)
      )
        throw new Error("Schema mismatch");
      return;
    }
    await c.query(sql);
    await c.query("INSERT INTO practice.migrations VALUES (1,$1)", [hash(sql)]);
  });
  console.log("Verified practice schema v1");
}
migrate()
  .catch((e) => {
    console.error(
      "Migration failed",
      e.code ?? "Check configuration or migration checksum",
    );
    process.exitCode = 1;
  })
  .finally(() => db().end());
