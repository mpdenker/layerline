import { execFile } from "child_process";
import { mkdtemp, readFile, rm, writeFile } from "fs/promises";
import { tmpdir } from "os";
import path from "path";
import { promisify } from "util";
import type { TemplateId } from "./catalog";

const exec = promisify(execFile);

const SCAD: Partial<Record<TemplateId, string>> = {
  gopro_mount: "gopro_mount.scad",
  knob: "knob.scad",
  bracket: "bracket.scad",
  hook: "hook.scad",
};

export async function maybeOpenscad(
  templateId: TemplateId,
  params: Record<string, string | number>,
): Promise<Buffer | null> {
  const file = SCAD[templateId];
  if (!file) return null;
  if (process.env.LAYERLINE_DISABLE_OPENSCAD === "1") return null;
  const source = path.join(process.cwd(), "cad", "templates", file);
  const dir = await mkdtemp(path.join(tmpdir(), "layerline-"));
  const out = path.join(dir, "part.stl");
  const defines = Object.entries(params)
    .filter(([, value]) => typeof value === "number")
    .flatMap(([key, value]) => ["-D", `${key}=${value}`]);
  try {
    await exec("openscad", ["-o", out, ...defines, source], { timeout: 25_000 });
    const stl = await readFile(out);
    if (stl.length < 100) return null;
    return stl;
  } catch {
    return null;
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}
