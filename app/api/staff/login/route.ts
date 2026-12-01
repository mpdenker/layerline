import { clearStaffCookie, setStaffCookie } from "@/lib/auth";
import { api, readJson } from "@/lib/http";
import { timingSafeEqual } from "crypto";

export async function POST(request: Request) {
  const body = (await readJson(request)) as { password?: string } | null;
  const expected = process.env.STAFF_PASSWORD ?? "";
  const given = body?.password ?? "";
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  const ok = expected.length > 0 && a.length === b.length && timingSafeEqual(a, b);
  if (!ok) return api({ ok: false, error: "unauthorized" }, 401);
  await setStaffCookie();
  return api({ ok: true });
}

export async function DELETE() {
  await clearStaffCookie();
  return api({ ok: true });
}
