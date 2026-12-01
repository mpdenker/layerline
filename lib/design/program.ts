import path from "path";
import opentype from "opentype.js";
import { ExtrudeGeometry, Path, Shape } from "three";
import { along, box, coneZ, cylinderZ, merge, meshBounds, rotateX, rotateY, rotateZ, scaleMesh, sphere, translate, tubeZ, type Mesh } from "./mesh";

export type Vec3 = [number, number, number];
export type Axis = "x" | "y" | "z";
export type ShapeName =
  | "rect"
  | "roundrect"
  | "circle"
  | "shield"
  | "star"
  | "heart"
  | "diamond"
  | "hex"
  | "wing"
  | "crescent"
  | "bolt"
  | "tag";

export type Part =
  | { op: "box"; size: Vec3; at?: Vec3; rot?: Vec3 }
  | { op: "cyl"; r: number; h: number; at?: Vec3; rot?: Vec3; axis?: Axis }
  | { op: "cone"; r: number; h: number; at?: Vec3; rot?: Vec3 }
  | { op: "sphere"; r: number; at?: Vec3; segments?: number }
  | { op: "tube"; r: number; inner?: number; h: number; at?: Vec3; rot?: Vec3; axis?: Axis; arc?: [number, number] }
  | {
      op: "extrude";
      shape: ShapeName;
      w?: number;
      h?: number;
      r?: number;
      depth: number;
      at?: Vec3;
      rot?: Vec3;
      hole?: "ring" | "keyhole";
      holeAt?: [number, number];
      holeR?: number;
    }
  | {
      op: "text";
      text: string;
      fontSize?: number;
      depth: number;
      at?: Vec3;
      rot?: Vec3;
      maxWidth?: number;
      role?: "label" | "sub";
      font?: "display" | "text";
    }
  | {
      op: "engrave";
      shape: ShapeName;
      w: number;
      h: number;
      depth: number;
      text: string;
      fontSize?: number;
      recess?: number;
      at?: Vec3;
      rot?: Vec3;
    };

export type Program = { v: 1; parts: Part[]; stand?: boolean };

const SHAPES = new Set<ShapeName>(["rect", "roundrect", "circle", "shield", "star", "heart", "diamond", "hex", "wing", "crescent", "bolt", "tag"]);

let fonts: Partial<Record<"display" | "text" | "body", opentype.Font>> = {};

function loadFont(file: string): opentype.Font {
  return opentype.loadSync(path.join(process.cwd(), "assets/fonts", file));
}

function fontFor(kind: "display" | "text", sample: string): opentype.Font {
  if (kind === "display") {
    fonts.display ??= loadFont("Orbitron.ttf");
    if (supports(fonts.display, sample)) return fonts.display;
  }
  fonts.body ??= loadFont("Inter-Bold.ttf");
  return fonts.body;
}

function supports(face: opentype.Font, sample: string): boolean {
  for (const char of sample) {
    if (char === " ") continue;
    const glyph = face.charToGlyph(char);
    if (!glyph || glyph.index === 0 || glyph.name === ".notdef") return false;
  }
  return true;
}

export function compileFromParams(params: Record<string, string | number>): Mesh {
  const backupText = String(params.text || "Layerline").slice(0, 28);
  let program = readProgram(params.program);
  if (!program.parts.length) program = backupProgram(backupText);
  let mesh: Mesh;
  try {
    mesh = compileProgram(program);
    if (mesh.positions.length < 9) mesh = compileProgram(backupProgram(backupText));
  } catch {
    mesh = compileProgram(backupProgram(backupText));
  }
  const scale = clamp(Number(params.scale) || 1, 0.35, 3);
  if (scale !== 1) mesh = scaleMesh(mesh, scale);
  const fit = Number(params.fit_mm);
  if (Number.isFinite(fit) && fit > 0) {
    const bounds = meshBounds(mesh);
    const current = Math.max(bounds.x, 1);
    mesh = scaleMesh(mesh, clamp(fit / current, 0.25, 4));
  }
  let bounds = meshBounds(mesh);
  const maxDim = Math.max(bounds.x, bounds.y, bounds.z, 0.1);
  if (maxDim > 220) mesh = scaleMesh(mesh, 220 / maxDim);
  else if (maxDim < 12) mesh = scaleMesh(mesh, 18 / maxDim);
  bounds = meshBounds(mesh);
  const cx = (bounds.min[0] + bounds.max[0]) / 2;
  const cy = (bounds.min[1] + bounds.max[1]) / 2;
  return translate(mesh, [-cx, -cy, -bounds.min[2]]);
}

export function compileProgram(program: Program): Mesh {
  const parts = program.parts.map(compilePart).filter((part): part is Mesh => !!part && part.positions.length > 0);
  let mesh = merge(parts);
  if (program.stand) mesh = rotateX(mesh, Math.PI / 2);
  return mesh;
}

export function readProgram(value: unknown): Program {
  if (!value) return { v: 1, parts: [] };
  try {
    const parsed = typeof value === "string" ? JSON.parse(value) : value;
    return sanitizeProgram(parsed) ?? { v: 1, parts: [] };
  } catch {
    return { v: 1, parts: [] };
  }
}

export function sanitizeProgram(raw: unknown): Program | null {
  const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  const list = Array.isArray(raw) ? raw : source && Array.isArray(source.parts) ? source.parts : null;
  if (!list) return null;
  const parts: Part[] = [];
  for (const item of list.slice(0, 36)) {
    const part = sanitizePart(item);
    if (part) parts.push(part);
  }
  if (!parts.length) return null;
  const stand = source ? Boolean(source.stand) : false;
  return { v: 1, parts, stand };
}

export function rewriteLabels(program: Program, text: string): Program {
  const clean = text.replace(/\s+/g, " ").trim().slice(0, 32);
  const words = clean.split(" ").filter(Boolean);
  const lines = words.length >= 2 && clean.length > 12 ? [words.slice(0, -1).join(" "), words[words.length - 1]!] : [clean];
  let usedLabel = false;
  const parts = program.parts.map((part) => {
    if (part.op !== "text") return part;
    if (part.role === "sub" && lines[1]) return { ...part, text: lines[1]!.toUpperCase() };
    if (part.role === "label" || (!part.role && !usedLabel)) {
      usedLabel = true;
      return { ...part, text: (lines[0] ?? clean).toUpperCase() };
    }
    return part;
  });
  return { ...program, parts };
}

function backupProgram(text: string): Program {
  return {
    v: 1,
    stand: true,
    parts: [
      { op: "extrude", shape: "roundrect", w: 70, h: 36, r: 4, depth: 3, at: [0, 0, 1.5] },
      { op: "text", text: text.toUpperCase(), fontSize: 10, depth: 1.2, at: [0, 0, 3.6], maxWidth: 58, role: "label", font: "text" },
    ],
  };
}

function sanitizePart(raw: unknown): Part | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const op = row.op;
  const at = vec3(row.at);
  const rot = vec3(row.rot);
  if (op === "box") {
    const size = vec3(row.size) ?? [10, 10, 10];
    return { op, size: size.map((value) => clamp(value, 0.6, 180)) as Vec3, at, rot };
  }
  if (op === "cyl" || op === "cone") {
    const r = clamp(num(row.r, 5), 0.4, 90);
    const h = clamp(num(row.h, 10), 0.4, 180);
    if (op === "cone") return { op, r, h, at, rot };
    const axis = axisOf(row.axis);
    return { op, r, h, at, rot, axis };
  }
  if (op === "sphere") {
    return { op, r: clamp(num(row.r, 5), 0.4, 80), at, segments: clamp(Math.round(num(row.segments, 12)), 6, 18) };
  }
  if (op === "tube") {
    const r = clamp(num(row.r, 5), 0.6, 80);
    const inner = clamp(num(row.inner, r * 0.55), 0, r - 0.4);
    const arc = pair(row.arc);
    return { op, r, inner, h: clamp(num(row.h, 3), 0.4, 80), at, rot, axis: axisOf(row.axis), arc: arc ?? undefined };
  }
  if (op === "extrude") {
    const shape = shapeOf(row.shape);
    const hole = row.hole === "ring" || row.hole === "keyhole" ? row.hole : undefined;
    return {
      op,
      shape,
      w: clamp(num(row.w, 20), 1, 200),
      h: clamp(num(row.h, 20), 1, 200),
      r: row.r == null ? undefined : clamp(num(row.r, 2), 0, 40),
      depth: clamp(num(row.depth, 2), 0.4, 40),
      at,
      rot,
      hole,
      holeAt: pair(row.holeAt) ?? undefined,
      holeR: row.holeR == null ? undefined : clamp(num(row.holeR, 2.5), 0.6, 20),
    };
  }
  if (op === "text") {
    const text = String(row.text ?? "").replace(/\s+/g, " ").trim().slice(0, 28);
    if (!text) return null;
    const role = row.role === "label" || row.role === "sub" ? row.role : undefined;
    return {
      op,
      text,
      fontSize: clamp(num(row.fontSize ?? row.size, 8), 2, 40),
      depth: clamp(num(row.depth, 1), 0.4, 8),
      at,
      rot,
      maxWidth: row.maxWidth == null ? undefined : clamp(num(row.maxWidth, 40), 4, 180),
      role,
      font: row.font === "display" ? "display" : "text",
    };
  }
  if (op === "engrave") {
    const text = String(row.text ?? "").replace(/\s+/g, " ").trim().slice(0, 28);
    return {
      op,
      shape: shapeOf(row.shape),
      w: clamp(num(row.w, 40), 4, 200),
      h: clamp(num(row.h, 20), 4, 200),
      depth: clamp(num(row.depth, 3), 0.8, 12),
      text,
      fontSize: clamp(num(row.fontSize, 8), 2, 30),
      recess: clamp(num(row.recess, 0.6), 0.2, 3),
      at,
      rot,
    };
  }
  return null;
}

function compilePart(part: Part): Mesh | null {
  if (part.op === "box") return pose(box(part.size[0], part.size[1], part.size[2]), part.rot, part.at);
  if (part.op === "cyl") return pose(along(cylinderZ(part.r, part.h, 28), part.axis ?? "z"), part.rot, part.at);
  if (part.op === "cone") return pose(coneZ(part.r, part.h, [0, 0, 0], 20), part.rot, part.at);
  if (part.op === "sphere") return pose(sphere(part.r, [0, 0, 0], part.segments ?? 12), undefined, part.at);
  if (part.op === "tube") {
    const arc = part.arc ?? [0, 360];
    const start = (arc[0] * Math.PI) / 180;
    let end = (arc[1] * Math.PI) / 180;
    if (end <= start) end += Math.PI * 2;
    const tube = tubeZ(part.r, part.inner ?? 0, part.h, 32, start, end);
    return pose(along(tube, part.axis ?? "z"), part.rot, part.at);
  }
  if (part.op === "extrude") return pose(extrudeShape(part), part.rot, part.at);
  if (part.op === "text") return pose(extrudeText(part), part.rot, part.at);
  if (part.op === "engrave") return pose(engravePlate(part), part.rot, part.at);
  return null;
}

function pose(mesh: Mesh, rot?: Vec3, at?: Vec3): Mesh {
  let next = mesh;
  if (rot) {
    if (rot[0]) next = rotateX(next, (rot[0] * Math.PI) / 180);
    if (rot[1]) next = rotateY(next, (rot[1] * Math.PI) / 180);
    if (rot[2]) next = rotateZ(next, (rot[2] * Math.PI) / 180);
  }
  if (at && (at[0] || at[1] || at[2])) next = translate(next, at);
  return next;
}

function extrudeShape(part: Extract<Part, { op: "extrude" }>): Mesh {
  const shape = makeShape(part.shape, part.w ?? 20, part.h ?? 20, part.r ?? 2);
  if (part.hole === "ring") {
    const at = part.holeAt ?? [-(part.w ?? 20) / 2 + 8, 0];
    const hole = new Path();
    hole.absarc(at[0], at[1], part.holeR ?? 2.6, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  } else if (part.hole === "keyhole") {
    shape.holes.push(keyhole(part.holeAt ?? [0, 0], part.holeR ?? 3.2));
  }
  return centerZ(shapeToMesh([shape], part.depth), part.depth);
}

function extrudeText(part: Extract<Part, { op: "text" }>): Mesh {
  const shapes = textShapes(part.text, part.fontSize ?? 8, part.maxWidth, part.font ?? "text");
  if (!shapes.length) return { positions: [], indices: [] };
  return centerZ(shapeToMesh(shapes, part.depth), part.depth);
}

function engravePlate(part: Extract<Part, { op: "engrave" }>): Mesh {
  const plate = makeShape(part.shape, part.w, part.h, Math.min(part.w, part.h) * 0.08);
  const recess = Math.min(part.recess ?? 0.6, part.depth * 0.45);
  const base = shapeToMesh([plate], Math.max(0.4, part.depth - recess));
  if (!part.text) return centerZ(base, part.depth);
  const letters = textShapes(part.text, part.fontSize ?? Math.min(part.h * 0.42, 12), part.w * 0.72, "text");
  if (!letters.length) return centerZ(base, part.depth);
  const skin = plate.clone();
  const islands: Shape[] = [];
  for (const letter of letters) {
    skin.holes.push(outerPath(letter));
    for (const hole of letter.holes) {
      const island = new Shape();
      for (const curve of hole.curves) island.add(curve.clone());
      islands.push(island);
    }
  }
  const top = shapeToMesh([skin, ...islands], recess);
  const lifted = translate(top, [0, 0, part.depth - recess]);
  return centerZ(merge([base, lifted]), part.depth);
}

function textShapes(text: string, fontSize: number, maxWidth: number | undefined, font: "display" | "text"): Shape[] {
  const face = fontFor(font, text);
  const natural = face.getAdvanceWidth(text, fontSize);
  const size = maxWidth && natural > maxWidth ? fontSize * (maxWidth / natural) : fontSize;
  const advance = face.getAdvanceWidth(text, size);
  const path = face.getPath(text, -advance / 2, size * 0.32, size);
  return commandsToShapes(path.commands);
}

type Cmd = opentype.PathCommand;

function commandsToShapes(commands: Cmd[]): Shape[] {
  const contours: Cmd[][] = [];
  let current: Cmd[] = [];
  for (const cmd of commands) {
    if (cmd.type === "M" && current.length) {
      contours.push(current);
      current = [];
    }
    current.push(cmd);
  }
  if (current.length) contours.push(current);
  const stamped = contours.map((cmds) => ({ cmds, area: contourArea(cmds) }));
  const dominant = stamped.reduce((best, item) => (Math.abs(item.area) > Math.abs(best.area) ? item : best));
  const outerSign = Math.sign(dominant.area) || 1;
  const outers = stamped.filter((item) => Math.sign(item.area) === outerSign && Math.abs(item.area) > 0.15);
  const holes = stamped.filter((item) => Math.sign(item.area) === -outerSign && Math.abs(item.area) > 0.15);
  const shapes: Shape[] = [];
  const source = outers.length ? outers : stamped;
  for (const outer of source) {
    const shape = new Shape();
    draw(shape, outer.cmds);
    for (const hole of holes) {
      if (!contains(outer.cmds, hole.cmds)) continue;
      const path = new Path();
      draw(path, hole.cmds);
      shape.holes.push(path);
    }
    shapes.push(shape);
  }
  return shapes;
}

function draw(target: Shape | Path, cmds: Cmd[]) {
  for (const cmd of cmds) {
    if (cmd.type === "M") target.moveTo(cmd.x, -cmd.y);
    else if (cmd.type === "L") target.lineTo(cmd.x, -cmd.y);
    else if (cmd.type === "C") target.bezierCurveTo(cmd.x1, -cmd.y1, cmd.x2, -cmd.y2, cmd.x, -cmd.y);
    else if (cmd.type === "Q") target.quadraticCurveTo(cmd.x1, -cmd.y1, cmd.x, -cmd.y);
    else if (cmd.type === "Z") target.closePath();
  }
}

function contourArea(cmds: Cmd[]): number {
  const pts = sample(cmds);
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    area += a.x * -b.y - b.x * -a.y;
  }
  return area / 2;
}

function sample(cmds: Cmd[]): Array<{ x: number; y: number }> {
  const pts: Array<{ x: number; y: number }> = [];
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  for (const cmd of cmds) {
    if (cmd.type === "M") {
      cx = cmd.x;
      cy = cmd.y;
      sx = cx;
      sy = cy;
      pts.push({ x: cx, y: cy });
    } else if (cmd.type === "L") {
      cx = cmd.x;
      cy = cmd.y;
      pts.push({ x: cx, y: cy });
    } else if (cmd.type === "C") {
      for (let step = 1; step <= 4; step++) pts.push(cubic(cx, cy, cmd.x1, cmd.y1, cmd.x2, cmd.y2, cmd.x, cmd.y, step / 4));
      cx = cmd.x;
      cy = cmd.y;
    } else if (cmd.type === "Q") {
      for (let step = 1; step <= 4; step++) pts.push(quad(cx, cy, cmd.x1, cmd.y1, cmd.x, cmd.y, step / 4));
      cx = cmd.x;
      cy = cmd.y;
    } else if (cmd.type === "Z") {
      cx = sx;
      cy = sy;
    }
  }
  return pts;
}

function cubic(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, t: number) {
  const mt = 1 - t;
  return { x: mt ** 3 * x0 + 3 * mt ** 2 * t * x1 + 3 * mt * t ** 2 * x2 + t ** 3 * x3, y: mt ** 3 * y0 + 3 * mt ** 2 * t * y1 + 3 * mt * t ** 2 * y2 + t ** 3 * y3 };
}

function quad(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, t: number) {
  const mt = 1 - t;
  return { x: mt ** 2 * x0 + 2 * mt * t * x1 + t ** 2 * x2, y: mt ** 2 * y0 + 2 * mt * t * y1 + t ** 2 * y2 };
}

function contains(outer: Cmd[], hole: Cmd[]): boolean {
  const pt = sample(hole)[0];
  if (!pt) return false;
  const pts = sample(outer);
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const yi = pts[i]!.y;
    const yj = pts[j]!.y;
    const xi = pts[i]!.x;
    const xj = pts[j]!.x;
    const intersect = yi > pt.y !== yj > pt.y && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function shapeToMesh(shapes: Shape[], depth: number): Mesh {
  const positions: number[] = [];
  const indices: number[] = [];
  for (const shape of shapes) {
    const geom = new ExtrudeGeometry(shape, { depth: Math.max(depth, 0.2), bevelEnabled: false, curveSegments: 8 });
    const pos = geom.getAttribute("position");
    const index = geom.getIndex();
    const base = positions.length / 3;
    for (let i = 0; i < pos.count; i++) positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
    if (index) {
      for (let i = 0; i < index.count; i++) indices.push(base + index.getX(i));
    } else {
      for (let i = 0; i < pos.count; i++) indices.push(base + i);
    }
    geom.dispose();
  }
  return { positions, indices };
}

function centerZ(mesh: Mesh, depth: number): Mesh {
  return translate(mesh, [0, 0, -depth / 2]);
}

function outerPath(shape: Shape): Path {
  const path = new Path();
  for (const curve of shape.curves) path.add(curve.clone());
  return path;
}

function makeShape(name: ShapeName, w: number, h: number, radius: number): Shape {
  if (name === "circle") return circle(Math.min(w, h) / 2);
  if (name === "roundrect" || name === "tag") return roundRect(w, h, radius || Math.min(w, h) * 0.18);
  if (name === "shield") return shield(w, h);
  if (name === "star") return star(w, h);
  if (name === "heart") return heart(w, h);
  if (name === "diamond") return polygon([[0, h / 2], [w / 2, 0], [0, -h / 2], [-w / 2, 0]]);
  if (name === "hex") return polygon(hexPoints(w / 2, h / 2));
  if (name === "wing") return polygon(wingPoints(w, h));
  if (name === "crescent") return crescent(Math.min(w, h) / 2);
  if (name === "bolt") return polygon(boltPoints(w, h));
  return roundRect(w, h, Math.min(radius, 1.5));
}

function circle(r: number): Shape {
  const shape = new Shape();
  shape.absarc(0, 0, r, 0, Math.PI * 2, false);
  return shape;
}

function roundRect(w: number, h: number, radius: number): Shape {
  const shape = new Shape();
  const r = Math.min(radius, w / 2, h / 2);
  const x = -w / 2;
  const y = -h / 2;
  shape.moveTo(x + r, y);
  shape.lineTo(x + w - r, y);
  shape.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  shape.lineTo(x + w, y + h - r);
  shape.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  shape.lineTo(x + r, y + h);
  shape.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  shape.lineTo(x, y + r);
  shape.absarc(x + r, y + r, r, Math.PI, (Math.PI * 3) / 2, false);
  return shape;
}

function shield(w: number, h: number): Shape {
  const x = w / 2;
  const y = h / 2;
  return polygon([
    [-x * 0.62, y * 0.96],
    [0, y],
    [x * 0.62, y * 0.96],
    [x, y * 0.55],
    [x, -y * 0.05],
    [x * 0.72, -y * 0.42],
    [0, -y],
    [-x * 0.72, -y * 0.42],
    [-x, -y * 0.05],
    [-x, y * 0.55],
  ]);
}

function star(w: number, h: number): Shape {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const rx = i % 2 === 0 ? w / 2 : w * 0.2;
    const ry = i % 2 === 0 ? h / 2 : h * 0.2;
    pts.push([Math.cos(angle) * rx, Math.sin(angle) * ry]);
  }
  return polygon(pts);
}

function heart(w: number, h: number): Shape {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= 40; i++) {
    const t = (i / 40) * Math.PI * 2;
    const x = 16 * Math.sin(t) ** 3;
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    pts.push([x, y]);
  }
  return polygon(fitPoints(pts, w, h));
}

function crescent(r: number): Shape {
  const shape = circle(r);
  const hole = new Path();
  hole.absarc(r * 0.38, r * 0.08, r * 0.78, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  return shape;
}

function hexPoints(rx: number, ry: number): Array<[number, number]> {
  return Array.from({ length: 6 }, (_, i) => {
    const angle = -Math.PI / 2 + (i * Math.PI) / 3;
    return [Math.cos(angle) * rx, Math.sin(angle) * ry] as [number, number];
  });
}

function wingPoints(w: number, h: number): Array<[number, number]> {
  return [
    [0, 0],
    [w * 0.22, h * 0.38],
    [w * 0.62, h * 0.5],
    [w, h * 0.16],
    [w * 0.74, -h * 0.02],
    [w * 0.92, -h * 0.3],
    [w * 0.42, -h * 0.1],
    [w * 0.2, -h * 0.42],
    [0, -h * 0.06],
  ];
}

function boltPoints(w: number, h: number): Array<[number, number]> {
  return [
    [w * 0.12, h / 2],
    [-w * 0.08, h * 0.06],
    [w * 0.16, h * 0.06],
    [-w * 0.18, -h / 2],
    [w * 0.02, -h * 0.08],
    [-w * 0.14, -h * 0.08],
  ];
}

function polygon(pts: Array<[number, number]>): Shape {
  const shape = new Shape();
  shape.moveTo(pts[0]![0], pts[0]![1]);
  for (const [x, y] of pts.slice(1)) shape.lineTo(x, y);
  shape.closePath();
  return shape;
}

function fitPoints(pts: Array<[number, number]>, w: number, h: number): Array<[number, number]> {
  const xs = pts.map((pt) => pt[0]);
  const ys = pts.map((pt) => pt[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const sx = w / (maxX - minX || 1);
  const sy = h / (maxY - minY || 1);
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  return pts.map(([x, y]) => [(x - cx) * sx, (y - cy) * sy]);
}

function keyhole(at: [number, number], r: number): Path {
  const path = new Path();
  const [cx, cy] = at;
  const slot = r * 0.46;
  const neck = cy - r * 0.15;
  const bottom = cy - r * 2.15;
  path.moveTo(cx - slot, bottom);
  path.lineTo(cx - slot, neck);
  path.absarc(cx, cy, r, Math.PI * 1.16, Math.PI * -0.16, true);
  path.lineTo(cx + slot, bottom);
  path.closePath();
  return path;
}

function shapeOf(value: unknown): ShapeName {
  return typeof value === "string" && SHAPES.has(value as ShapeName) ? (value as ShapeName) : "rect";
}

function axisOf(value: unknown): Axis {
  return value === "x" || value === "y" || value === "z" ? value : "z";
}

function vec3(value: unknown): Vec3 | undefined {
  if (!Array.isArray(value) || value.length < 3) return undefined;
  return [num(value[0], 0), num(value[1], 0), num(value[2], 0)];
}

function pair(value: unknown): [number, number] | null {
  if (!Array.isArray(value) || value.length < 2) return null;
  return [num(value[0], 0), num(value[1], 0)];
}

function num(value: unknown, fallback: number): number {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(n) ? n : fallback;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}
