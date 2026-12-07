import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
const mac = (data: string) =>
  createHmac("sha256", process.env.BETTER_AUTH_SECRET!)
    .update("vapi-v1:" + data)
    .digest("hex");
export function token() {
  const data = randomBytes(24).toString("hex");
  return data + "." + mac(data);
}
export function trusted(value: string) {
  if (
    !process.env.BETTER_AUTH_SECRET ||
    !/^[0-9a-f]{48}\.[0-9a-f]{64}$/.test(value)
  )
    return false;
  const [data, sig] = value.split(".");
  return timingSafeEqual(Buffer.from(sig), Buffer.from(mac(data)));
}
