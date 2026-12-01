import { clearStaffCookie } from "@/lib/auth";
import { api } from "@/lib/http";

export async function POST() {
  await clearStaffCookie();
  return api({ ok: true });
}
