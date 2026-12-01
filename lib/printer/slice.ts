import { execFile } from "child_process";
import { access, mkdtemp, readFile, rm, writeFile } from "fs/promises";
import { constants } from "fs";
import { tmpdir } from "os";
import path from "path";
import { promisify } from "util";

const exec = promisify(execFile);

const CANDIDATES = ["prusa-slicer", "prusa-slicer-console", "PrusaSlicer", "orca-slicer", "OrcaSlicer"];

export async function findSlicer(): Promise<string> {
  const fromEnv = process.env.SLICER_BIN?.trim();
  if (fromEnv) return resolveBin(fromEnv);
  for (const name of CANDIDATES) {
    try {
      return await resolveBin(name);
    } catch {
      // Try the next known binary name.
    }
  }
  throw new Error("No CLI slicer found. Install PrusaSlicer or OrcaSlicer, or set SLICER_BIN to the binary.");
}

async function resolveBin(bin: string): Promise<string> {
  if (bin.includes("/")) {
    await access(bin, constants.X_OK);
    return bin;
  }
  const { stdout } = await exec("which", [bin], { timeout: 2_000 });
  const found = stdout.trim().split("\n")[0];
  if (!found) throw new Error(`Slicer ${bin} was not found on PATH.`);
  return found;
}

export function fdmProfile(bed?: { x: number; y: number; z: number }): string {
  const x = Math.max(100, Math.round(bed?.x ?? 250));
  const y = Math.max(100, Math.round(bed?.y ?? 210));
  const z = Math.max(50, Math.round(bed?.z ?? 220));
  return [
    "printer_technology = FFF",
    `bed_shape = 0x0,${x}x0,${x}x${y},0x${y}`,
    `max_print_height = ${z}`,
    "gcode_flavor = marlin",
    "layer_height = 0.2",
    "first_layer_height = 0.2",
    "nozzle_diameter = 0.4",
    "filament_diameter = 1.75",
    "temperature = 210",
    "first_layer_temperature = 215",
    "bed_temperature = 60",
    "first_layer_bed_temperature = 60",
    "fill_density = 15%",
    "perimeters = 3",
    "top_solid_layers = 4",
    "bottom_solid_layers = 4",
    "skirts = 1",
    "skirt_distance = 3",
    "brim_width = 0",
    "support_material = 0",
    "use_relative_e_distances = 0",
    "retract_length = 0.8",
    "retract_speed = 35",
    "travel_speed = 150",
    "perimeter_speed = 45",
    "infill_speed = 60",
    "first_layer_speed = 20",
    "default_acceleration = 1000",
    "",
  ].join("\n");
}

/** Slice an STL to G-code with PrusaSlicer or OrcaSlicer. OpenSCAD has already produced the STL. */
export async function sliceWithCli(
  stl: Buffer,
  filename: string,
  bed?: { x: number; y: number; z: number },
): Promise<{ gcode: Buffer; slicer: string }> {
  const bin = await findSlicer();
  const dir = await mkdtemp(path.join(tmpdir(), "layerline-slice-"));
  const stlName = filename.toLowerCase().endsWith(".stl") ? filename : `${filename}.stl`;
  const stlPath = path.join(dir, stlName);
  const gcodePath = path.join(dir, "part.gcode");
  const iniPath = path.join(dir, "printer.ini");
  try {
    await writeFile(stlPath, stl);
    await writeFile(iniPath, fdmProfile(bed));
    const args = ["--export-gcode", "--load", iniPath];
    const extra = process.env.SLICER_PROFILE?.trim();
    if (extra) args.push("--load", extra);
    args.push("--output", gcodePath, stlPath);
    try {
      await exec(bin, args, { timeout: 90_000, maxBuffer: 8 * 1024 * 1024 });
    } catch (error) {
      const stderr = error && typeof error === "object" && "stderr" in error ? String((error as { stderr?: unknown }).stderr ?? "") : "";
      const message = error instanceof Error ? error.message : "slicer failed";
      throw new Error(`Slicer failed (${path.basename(bin)}): ${(stderr.trim() || message).slice(0, 400)}`);
    }
    const gcode = await readFile(gcodePath);
    if (gcode.length < 20) throw new Error("Slicer wrote an empty G-code file.");
    return { gcode, slicer: path.basename(bin) };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}
