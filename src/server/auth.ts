import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { drizzle } from "drizzle-orm/node-postgres";
import { pgSchema, text, boolean, timestamp } from "drizzle-orm/pg-core";
import { db } from "./db";

import { appOrigin, trustedBrowserOrigin } from "./origin";

const space = pgSchema("practice");
const time = (name: string) => timestamp(name, { withTimezone: true });
const base = () => ({
  id: text("id").primaryKey(),
  createdAt: time("created_at"),
  updatedAt: time("updated_at"),
});
const schema = {
  user: space.table("users", {
    ...base(),
    name: text(),
    email: text(),
    emailVerified: boolean("email_verified"),
    image: text(),
  }),
  session: space.table("sessions", {
    ...base(),
    token: text(),
    userId: text("user_id"),
    expiresAt: time("expires_at"),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
  }),
  account: space.table("accounts", {
    ...base(),
    accountId: text("account_id"),
    providerId: text("provider_id"),
    userId: text("user_id"),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: time("access_token_expires_at"),
    refreshTokenExpiresAt: time("refresh_token_expires_at"),
    scope: text(),
    password: text(),
  }),
  verification: space.table("verifications", {
    ...base(),
    identifier: text(),
    value: text(),
    expiresAt: time("expires_at"),
  }),
};
function makeAuth() {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32)
    throw new Error("Set a strong BETTER_AUTH_SECRET");
  return betterAuth({
    secret,
    baseURL: appOrigin(),
    trustedOrigins: (request) => {
      const local = request && trustedBrowserOrigin(request);
      return local ? [appOrigin(), local] : [appOrigin()];
    },
    database: drizzleAdapter(drizzle(db(), { schema }), {
      provider: "pg",
      schema,
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      maxPasswordLength: 128,
    },
    session: { expiresIn: 86400 * 7, disableSessionRefresh: true },
    rateLimit: { enabled: true },
    telemetry: { enabled: false },
    logger: { disabled: true },
  });
}
let instance: ReturnType<typeof makeAuth> | undefined;
export const auth = () => (instance ??= makeAuth());
