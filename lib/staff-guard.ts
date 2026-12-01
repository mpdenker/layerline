import { isStaff } from "./auth";
import { api } from "./http";

export async function staffOnly() {
  if (!(await isStaff())) return api({ ok: false, error: "unauthorized" }, 401);
  return null;
}
