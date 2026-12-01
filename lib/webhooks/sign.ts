import { createHmac } from "crypto";

/** Stripe-style header. HMAC-SHA256 is over the exact characters `${t}.${rawBody}`. */
export function signWebhookBody(rawBody: string, secret: string, timestamp: number): string {
  const mac = createHmac("sha256", secret).update(`${timestamp}.${rawBody}`, "utf8").digest("hex");
  return `t=${timestamp},v1=${mac}`;
}

/** JSON bytes that will be sent, plus the headers that sign those exact bytes. */
export function signedWebhookRequest(payload: unknown, secret: string, timestamp = Math.floor(Date.now() / 1000)) {
  const rawBody = JSON.stringify(payload);
  return {
    rawBody,
    headers: {
      "content-type": "application/json",
      "X-Layerline-Signature": signWebhookBody(rawBody, secret, timestamp),
    },
  };
}
