import { prisma } from "@/lib/db";
import { api, readJson } from "@/lib/http";
import { staffOnly } from "@/lib/staff-guard";

export async function POST(request: Request) {
  const denied = await staffOnly();
  if (denied) return denied;
  const body = (await readJson(request)) as {
    name?: string;
    type?: string;
    bed_x_mm?: number;
    bed_y_mm?: number;
    bed_z_mm?: number;
    status?: string;
    printer_api_url?: string;
    printer_api_key?: string;
    printer_kind?: string;
  } | null;
  if (!body?.name?.trim() || !["fdm", "resin", "laser"].includes(body.type ?? "")) {
    return api({ ok: false, error: "invalid_body" }, 400);
  }
  const bedX = Number(body.bed_x_mm);
  const bedY = Number(body.bed_y_mm);
  const bedZ = Number(body.bed_z_mm);
  if (![bedX, bedY, bedZ].every((n) => Number.isFinite(n) && n > 0)) return api({ ok: false, error: "invalid_body" }, 400);
  const machine = await prisma.machine.create({
    data: {
      name: body.name.trim(),
      type: body.type!,
      bedXmm: bedX,
      bedYmm: bedY,
      bedZmm: bedZ,
      status: body.status === "offline" ? "offline" : "online",
      printerApiUrl: body.printer_api_url?.trim() || null,
      printerApiKey: body.printer_api_key?.trim() || null,
      printerKind: ["octoprint", "moonraker", "prusalink"].includes(body.printer_kind ?? "") ? body.printer_kind : null,
    },
  });
  return api({ ok: true, machine: { id: machine.id, name: machine.name } }, 201);
}
