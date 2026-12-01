import { createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";

const YEAR = 60 * 60 * 24 * 400;

export async function sessionId(): Promise<string> {
  const jar = await cookies();
  const existing = jar.get("ll_session")?.value;
  if (existing) return existing;
  const id = crypto.randomUUID();
  jar.set("ll_session", id, { httpOnly: true, sameSite: "lax", path: "/", maxAge: YEAR });
  return id;
}

export async function readSessionId(): Promise<string | null> {
  const jar = await cookies();
  return jar.get("ll_session")?.value ?? null;
}

export function staffToken(): string {
  const password = process.env.STAFF_PASSWORD ?? "";
  return createHmac("sha256", "layerline-staff-v1").update(password).digest("hex");
}

export async function isStaff(): Promise<boolean> {
  const jar = await cookies();
  const token = jar.get("ll_staff")?.value;
  if (!token || !process.env.STAFF_PASSWORD) return false;
  const expected = staffToken();
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function webhookAuthorized(header: string | null): boolean {
  const expected = process.env.LAYERLINE_WEBHOOK_SECRET ?? "";
  if (!expected || !header) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function setStaffCookie(): Promise<void> {
  const jar = await cookies();
  jar.set("ll_staff", staffToken(), { httpOnly: true, sameSite: "lax", path: "/", maxAge: YEAR });
}

export async function clearStaffCookie(): Promise<void> {
  const jar = await cookies();
  jar.set("ll_staff", "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
}
