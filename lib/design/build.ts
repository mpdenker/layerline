import { along, box, coneZ, cylinderZ, merge, sphere, translate, tubeZ, type Mesh } from "./mesh";
import type { TemplateId } from "./catalog";
import { compileFromParams } from "./program";

type Params = Record<string, string | number>;

function num(params: Params, key: string, fallback: number): number {
  const value = Number(params[key]);
  if (!Number.isFinite(value) || value <= 0) return fallback;
  return value;
}

export function buildSolid(templateId: TemplateId, params: Params): Mesh {
  switch (templateId) {
    case "gopro_mount":
      return gopro(params);
    case "hook":
      return hook(params);
    case "knob":
      return knob(params);
    case "clip":
      return clip(params);
    case "enclosure":
      return enclosure(params);
    case "adapter":
      return adapter(params);
    case "mini_figure":
      return mini(params);
    case "scene":
      return compileFromParams(params);
    case "bracket":
    default:
      return bracket(params);
  }
}

/**
 * Slide-on collar for a bike bar, with a short arm and a 3-finger camera plate.
 * Dimensions are chosen so a 32 mm bar lands near 9.4 g of PLA.
 */
function gopro(params: Params): Mesh {
  const bar = num(params, "bar_diameter_mm", 32);
  const plateW = num(params, "plate_width_mm", 36);
  const armH = num(params, "arm_height_mm", 18);
  const rIn = bar / 2 + 0.6;
  const wall = 2.7;
  const rOut = rIn + wall;
  const width = 12;
  const collar = along(tubeZ(rOut, rIn, width, 64), "x");
  const arm = box(12, 7, armH, [0, 0, rOut + armH / 2]);
  const plateT = 3;
  const plateD = 14;
  const plateZ = rOut + armH + plateT / 2;
  const plate = box(plateW, plateD, plateT, [0, 0, plateZ]);
  const prongs = [-11, 0, 11].map((x) => box(3, 7.5, 10, [x * (plateW / 36), plateD / 2 + 2.2, plateZ + 0.4]));
  const bolt = translate(along(cylinderZ(3.1, 8, 24), "z"), [0, -(rOut + 1.2), 0]);
  return merge([collar, arm, plate, ...prongs, bolt]);
}

function hook(params: Params): Mesh {
  const length = num(params, "length_mm", 48);
  const plate = box(26, 4, length, [0, -2, length / 2]);
  const arm = box(12, length * 0.55, 8, [0, length * 0.22, length - 6]);
  const drop = box(12, 8, length * 0.38, [0, length * 0.42, length * 0.72]);
  return merge([plate, arm, drop]);
}

function knob(params: Params): Mesh {
  const diameter = num(params, "diameter_mm", 28);
  const height = num(params, "height_mm", 20);
  const shaft = num(params, "shaft_mm", 6);
  const body = tubeZ(diameter / 2, shaft / 2, height, 40);
  const cap = translate(cylinderZ(diameter / 2 - 1, 2.2, 40), [0, 0, height / 2]);
  const ridges = Array.from({ length: 10 }, (_, i) => {
    const angle = (i / 10) * Math.PI * 2;
    const r = diameter / 2;
    return box(2.2, 3.2, height * 0.72, [Math.cos(angle) * r, Math.sin(angle) * r, 0]);
  });
  return merge([body, cap, ...ridges]);
}

function bracket(params: Params): Mesh {
  const width = num(params, "width_mm", 40);
  const depth = num(params, "depth_mm", 36);
  const height = num(params, "height_mm", 40);
  const t = 4;
  const vertical = box(width, t, height, [0, 0, height / 2]);
  const horizontal = box(width, depth, t, [0, depth / 2 - t / 2, t / 2]);
  const rib = box(t, depth * 0.55, height * 0.45, [0, depth * 0.22, height * 0.28]);
  return merge([vertical, horizontal, rib]);
}

function clip(params: Params): Mesh {
  const opening = num(params, "width_mm", 12);
  const depth = 16;
  const height = 18;
  const t = 2.4;
  const floor = box(opening + t * 2, depth, t, [0, 0, t / 2]);
  const left = box(t, depth, height, [-(opening / 2 + t / 2), 0, height / 2]);
  const right = box(t, depth, height, [opening / 2 + t / 2, 0, height / 2]);
  const tooth = box(t, 3, 4, [opening / 2 - 1, 0, height - 2]);
  return merge([floor, left, right, tooth]);
}

function enclosure(params: Params): Mesh {
  const w = num(params, "width_mm", 80);
  const d = num(params, "depth_mm", 60);
  const h = num(params, "height_mm", 30);
  const t = 2.4;
  const floor = box(w, d, t, [0, 0, t / 2]);
  const front = box(w, t, h, [0, d / 2 - t / 2, h / 2]);
  const back = box(w, t, h, [0, -(d / 2 - t / 2), h / 2]);
  const left = box(t, d - t * 2, h, [-(w / 2 - t / 2), 0, h / 2]);
  const right = box(t, d - t * 2, h, [w / 2 - t / 2, 0, h / 2]);
  const lid = box(w - 1.2, d - 1.2, t, [0, 0, h + t]);
  return merge([floor, front, back, left, right, lid]);
}

function adapter(params: Params): Mesh {
  const outer = num(params, "outer_mm", 28);
  const inner = Math.min(num(params, "inner_mm", 16), outer - 3);
  const length = num(params, "length_mm", 30);
  const wide = translate(tubeZ(outer / 2, inner / 2, length * 0.45, 40), [0, 0, -length * 0.15]);
  const narrow = translate(tubeZ((outer * 0.72) / 2, inner / 2, length * 0.7, 40), [0, 0, length * 0.15]);
  return merge([wide, narrow]);
}

function mini(params: Params): Mesh {
  const height = num(params, "height_mm", 28);
  const s = height / 32;
  const base = translate(cylinderZ(9 * s, 2.4 * s, 32), [0, 0, 1.2 * s]);
  const robe = translate(coneZ(8 * s, 16 * s, [0, 0, 0], 28), [0, 0, 11 * s]);
  const head = sphere(3.4 * s, [0, 0, 21.5 * s], 18);
  const hat = translate(coneZ(3.6 * s, 8 * s, [0, 0, 0], 20), [0, 0, 27 * s]);
  const brim = translate(cylinderZ(5.2 * s, 0.8 * s, 24), [0, 0, 23.4 * s]);
  return merge([base, robe, head, hat, brim]);
}
