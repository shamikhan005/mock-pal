import { test } from "node:test";
import assert from "node:assert/strict";
import { trustedBrowserOrigin } from "../src/server/origin";

test("local app accepts the actual browser host and port", () => {
  process.env.APP_URL = "http://localhost:3000";
  for (const origin of [
    "http://127.0.0.1:3000",
    "http://localhost:3135",
    "http://127.0.0.1:3135",
  ]) {
    const url = new URL(origin);
    const request = new Request(
      "http://localhost:" + url.port + "/api/interviews",
      { headers: { origin, host: url.host } },
    );
    assert.equal(trustedBrowserOrigin(request), origin);
  }
});
test("foreign origins and unrelated loopback ports cannot authorize a mutation", () => {
  process.env.APP_URL = "http://localhost:3000";
  for (const origin of [
    "https://example.org",
    "null",
    "http://localhost:3221",
    "http://127.0.0.1:3001",
    "http://localhost.evil.test:3000",
  ]) {
    assert.equal(
      trustedBrowserOrigin(
        new Request("http://localhost:3000/api/account", {
          headers: { origin, host: "localhost:3000" },
        }),
      ),
      undefined,
    );
  }
});
