import { prisma } from "../db";
import { priceJob, type MaterialRates, type PriceResult } from "../pricing";
import { CATALOG, PLATE_TEMPLATES, type Process, type TemplateId } from "./catalog";
import { buildSolid } from "./build";
import { buildPlate } from "./plate";
import { meshBounds, meshVolumeMm3, toSTL } from "./mesh";
import { maybeOpenscad } from "./openscad";
import type { ParseResult } from "./parse";

export type DesignDraft = {
  templateId: TemplateId;
  title: string;
  process: Process;
  processReason: string;
  params: Record<string, string | number>;
  materialId: string;
  svgSource: string | null;
  stl: Buffer | null;
  bbox: { x: number; y: number; z: number };
  massG: number | null;
  volumeMl: number | null;
  cutAreaCm2: number | null;
  estimatedMinutes: number;
  printabilityNotes: string;
  price: PriceResult;
  lead: string;
};

export async function realizeDesign(parsed: ParseResult): Promise<DesignDraft> {
  const materials = await prisma.material.findMany();
  const directed = directTemplate(parsed);
  const material = pickMaterial(materials, directed);
  const built = await buildGeometry(directed);
  const bbox = built.bbox;
  const density = material.density ?? (directed.process === "resin" ? 1.1 : 1.24);

  let massG: number | null = null;
  let volumeMl: number | null = null;
  let cutAreaCm2: number | null = null;
  let minutes = 20;
  if (directed.process === "laser" && (PLATE_TEMPLATES.has(directed.templateId) || directed.templateId === "scene")) {
    cutAreaCm2 = round2((directed.templateId === "scene" ? bbox.x * bbox.y : plateArea(directed)) / 100);
    minutes = Math.max(6, Math.round(5 + cutAreaCm2 * 0.045 + String(directed.params.text ?? "").length * 0.12));
  } else if (directed.process === "resin") {
    volumeMl = round2(built.volumeMm3 / 1000);
    massG = round1(volumeMl * density);
    minutes = Math.max(15, Math.round(18 + bbox.z * 0.55));
  } else {
    massG = round1((built.volumeMm3 / 1000) * density);
    minutes = Math.max(8, Math.round(massG / 0.2));
  }

  const quantity = directed.process === "laser" ? cutAreaCm2 ?? 0 : directed.process === "resin" ? volumeMl ?? 0 : massG ?? 0;
  const quantityLabel =
    directed.process === "laser"
      ? `${(cutAreaCm2 ?? 0).toFixed(1)} cm²`
      : directed.process === "resin"
        ? `${(volumeMl ?? 0).toFixed(1)} mL`
        : `${(massG ?? 0).toFixed(1)} g`;

  const price = priceJob(toRates(material), { quantity, minutes, quantityLabel });
  if (directed.process === "fdm") {
    price.assumptions.push("Print time assumes 0.20 g of PLA per minute.");
    price.assumptions.push(`Mass is the parametric mesh volume × ${density} g/cm³.`);
  } else if (directed.process === "resin") {
    price.assumptions.push("Resin time is a layer-count placeholder: about 0.55 min per millimetre of height plus an 18 min base.");
    price.assumptions.push(`Volume treats the mesh as a solid pour at ${density} g/mL.`);
  } else {
    price.assumptions.push("Laser time is a placeholder from sheet area and glyph count, not a measured toolpath.");
    price.assumptions.push("The outer SVG path is the cut. Filled glyphs are the engrave.");
  }

  const notes = await printability(directed.process, bbox, directed);

  const sceneTitle = directed.templateId === "scene" ? String(directed.params.title || "Custom design") : CATALOG[directed.templateId].title;
  const context =
    directed.templateId === "scene" ? String(directed.params.context || "") : (CATALOG[directed.templateId].context ?? "");
  return {
    templateId: directed.templateId,
    title: sceneTitle,
    process: directed.process,
    processReason: directed.processReason,
    params: { ...directed.params, context },
    materialId: material.id,
    svgSource: built.svg,
    stl: built.stl,
    bbox,
    massG,
    volumeMl,
    cutAreaCm2,
    estimatedMinutes: minutes,
    printabilityNotes: notes,
    price,
    lead: leadFor(directed),
  };
}

function directTemplate(parsed: ParseResult): ParseResult {
  if (parsed.process === "laser" && !PLATE_TEMPLATES.has(parsed.templateId) && parsed.templateId !== "scene") {
    const meta = CATALOG[parsed.templateId];
    const primary = parsed.params[meta.primaryParam];
    const text = `${meta.title}${primary ? ` · ${primary} mm` : ""}`;
    return {
      ...parsed,
      templateId: "profile_tag",
      title: "Flat profile tag",
      params: { ...CATALOG.profile_tag.defaults, text, source_template: parsed.templateId },
      materialHint: parsed.materialHint === "acrylic" ? "acrylic" : "birch",
    };
  }
  return parsed;
}

async function buildGeometry(parsed: ParseResult): Promise<{
  stl: Buffer;
  svg: string | null;
  bbox: { x: number; y: number; z: number };
  volumeMm3: number;
}> {
  if (PLATE_TEMPLATES.has(parsed.templateId)) {
    const width = numberParam(parsed, parsed.templateId === "coaster" ? "diameter_mm" : "width_mm", parsed.templateId === "coaster" ? 95 : 160);
    const height = parsed.templateId === "coaster" ? width : numberParam(parsed, "height_mm", 46);
    const plate = buildPlate({
      width,
      height,
      text: String(parsed.params.text ?? ""),
      shape: parsed.templateId === "coaster" ? "circle" : "rect",
      corner: parsed.templateId === "sign" ? 2 : 4,
      thickness: 3,
    });
    const bounds = meshBounds(plate.mesh);
    return {
      stl: plate.stl,
      svg: plate.svg,
      bbox: { x: bounds.x, y: bounds.y, z: bounds.z },
      volumeMm3: meshVolumeMm3(plate.mesh),
    };
  }

  const mesh = buildSolid(parsed.templateId, parsed.params);
  const scad = parsed.templateId === "scene" ? null : await maybeOpenscad(parsed.templateId, parsed.params);
  const stl = scad ?? toSTL(mesh);
  const bounds = meshBounds(mesh);
  const volume = scad ? Math.max(meshVolumeMm3(mesh), stlVolume(scad)) : meshVolumeMm3(mesh);
  return { stl, svg: null, bbox: { x: bounds.x, y: bounds.y, z: bounds.z }, volumeMm3: scad ? stlVolume(scad) || volume : volume };
}

function plateArea(parsed: ParseResult): number {
  if (parsed.templateId === "coaster") {
    const d = numberParam(parsed, "diameter_mm", 95);
    return Math.PI * (d / 2) ** 2;
  }
  const w = numberParam(parsed, "width_mm", 160);
  const h = numberParam(parsed, "height_mm", 46);
  return w * h;
}

function numberParam(parsed: ParseResult, key: string, fallback: number): number {
  const value = Number(parsed.params[key]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function pickMaterial(rows: Array<MaterialRates & { id: string; process: string; isDefault: boolean }>, parsed: ParseResult) {
  const hint = rows.find((row) => row.id === parsed.materialHint);
  if (hint && hint.process === parsed.process) return hint;
  const fallback =
    rows.find((row) => row.process === parsed.process && row.isDefault) ??
    rows.find((row) => row.process === parsed.process);
  if (!fallback) throw new Error(`No material seeded for ${parsed.process}`);
  return fallback;
}

function toRates(row: {
  id: string;
  name: string;
  unit: string;
  ratePerUnit: number;
  machineRatePerHour: number;
  handlingFee: number;
  markup: number;
  minimumOrder: number;
  density: number | null;
  assumption: string | null;
}): MaterialRates {
  return row;
}

async function printability(process: Process, bbox: { x: number; y: number; z: number }, parsed: ParseResult): Promise<string> {
  const machines = await prisma.machine.findMany({ where: { type: process } });
  const online = machines.filter((machine) => machine.status === "online" && bedFits(machine, bbox));
  const fit = online.length
    ? `Fits ${online.map((machine) => machine.name).join(", ")}.`
    : "No online machine of this type has a bed that fits this part.";
  const size = `${bbox.x} × ${bbox.y} × ${bbox.z} mm.`;
  if (parsed.templateId === "scene") {
    const note = String(parsed.params.note || "").trim();
    const disclaimer = String(parsed.params.disclaimer || "").trim();
    return [size, fit, note, disclaimer].filter(Boolean).join(" ");
  }
  if (parsed.templateId === "gopro_mount") {
    return `${size} ${fit} Slide-on collar with 0.6 mm clearance around a ${parsed.params.bar_diameter_mm} mm bar.`;
  }
  if (process === "laser") {
    return `${size} ${fit} Sheet thickness is 3 mm, under the laser's thickness limit when a machine is listed.`;
  }
  if (process === "resin") {
    return `${size} ${fit} Solid miniature, oriented upright. Supports are a shop-floor step, not in the file.`;
  }
  return `${size} ${fit}`;
}

export function bedFits(
  machine: { bedXmm: number; bedYmm: number; bedZmm: number },
  bbox: { x: number; y: number; z: number },
): boolean {
  if (bbox.z > machine.bedZmm + 0.05) return false;
  return (
    (bbox.x <= machine.bedXmm + 0.05 && bbox.y <= machine.bedYmm + 0.05) ||
    (bbox.y <= machine.bedXmm + 0.05 && bbox.x <= machine.bedYmm + 0.05)
  );
}

function leadFor(parsed: ParseResult): string {
  if (parsed.templateId === "scene") {
    const lead = String(parsed.params.lead || "I'll make this from the shapes in your note.");
    const disclaimer = String(parsed.params.disclaimer || "").trim();
    return disclaimer ? `${lead} ${disclaimer}` : lead;
  }
  if (parsed.templateId === "gopro_mount") {
    return `I'll design a slide-on collar for a ${parsed.params.bar_diameter_mm} mm bar, with a short arm and a three-finger camera plate.`;
  }
  if (parsed.templateId === "nameplate") {
    const finish = parsed.params.finish === "walnut" ? "walnut-look birch" : parsed.params.finish === "acrylic" ? "acrylic" : "birch";
    return `I'll cut a ${finish} nameplate that reads “${parsed.params.text}”.`;
  }
  if (parsed.templateId === "coaster") {
    const text = parsed.params.text ? ` reading “${parsed.params.text}”` : "";
    return `I'll cut a ${parsed.params.diameter_mm} mm coaster${text}.`;
  }
  if (parsed.templateId === "sign") {
    return `I'll cut a sign that reads “${parsed.params.text}”.`;
  }
  if (parsed.templateId === "mini_figure") {
    return `I'll model a ${parsed.params.height_mm} mm tabletop figure — base, robe, and hat — for resin.`;
  }
  if (parsed.templateId === "profile_tag") {
    return `Laser can't grow this into a 3D part, so I flattened it to a profile tag you can cut.`;
  }
  return `I'll model a ${CATALOG[parsed.templateId].title.toLowerCase()} from the sizes in your note.`;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function stlVolume(stl: Buffer): number {
  if (stl.length < 84) return 0;
  const triangles = stl.readUInt32LE(80);
  if (84 + triangles * 50 > stl.length + 10) return 0;
  let volume = 0;
  for (let i = 0; i < triangles; i++) {
    const o = 84 + i * 50 + 12;
    const ax = stl.readFloatLE(o);
    const ay = stl.readFloatLE(o + 4);
    const az = stl.readFloatLE(o + 8);
    const bx = stl.readFloatLE(o + 12);
    const by = stl.readFloatLE(o + 16);
    const bz = stl.readFloatLE(o + 20);
    const cx = stl.readFloatLE(o + 24);
    const cy = stl.readFloatLE(o + 28);
    const cz = stl.readFloatLE(o + 32);
    volume += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }
  return Math.abs(volume / 6);
}

export function assistantMessage(draft: DesignDraft): string {
  const qty =
    draft.process === "laser"
      ? `${(draft.cutAreaCm2 ?? 0).toFixed(1)} cm²`
      : draft.process === "resin"
        ? `${(draft.volumeMl ?? 0).toFixed(1)} mL`
        : `${(draft.massG ?? 0).toFixed(1)} g`;
  return [
    draft.lead,
    "",
    draft.processReason,
    "",
    `Quote ${usd(draft.price.quoteAmount)} · ${qty} · ${draft.estimatedMinutes} min.`,
    "Open the model to orbit it. Tell me what to change — the words, the size, or the process — and I'll revise it.",
  ].join("\n");
}

function usd(n: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);
}
