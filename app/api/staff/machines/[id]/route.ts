import { prisma } from "@/lib/db";
import { api, readJson } from "@/lib/http";
import { staffOnly } from "@/lib/staff-guard";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const denied = await staffOnly();
  if (denied) return denied;
  const { id } = await context.params;
  const body = (await readJson(request)) as { status?: string } | null;
  if (body?.status !== "online" && body?.status !== "offline") return api({ ok: false, error: "invalid_body" }, 400);
  const machine = await prisma.machine.findUnique({ where: { id } });
  if (!machine) return api({ ok: false, error: "not_found" }, 404);
  const updated = await prisma.machine.update({ where: { id }, data: { status: body.status } });
  return api({ ok: true, machine: { id: updated.id, status: updated.status } });
}
