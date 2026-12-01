import path from "path";
import opentype from "opentype.js";
import { ExtrudeGeometry, Path, Shape } from "three";
import { merge, meshBounds, meshVolumeMm3, toSTL, type Mesh } from "./mesh";

export type PlateSpec = {
  width: number;
  height: number;
  text: string;
  shape: "rect" | "circle";
  corner: number;
  thickness: number;
};

let font: opentype.Font | null = null;

function getFont(): opentype.Font {
  if (!font) {
    font = opentype.loadSync(path.join(process.cwd(), "assets/fonts/Inter-SemiBold.ttf"));
  }
  return font;
}

type Cmd = opentype.PathCommand;

export function buildPlate(spec: PlateSpec): { mesh: Mesh; svg: string; stl: Buffer } {
  const text = spec.text.trim();
  const shapes = plateShapes(spec);
  const letterShapes = text ? textShapes(spec) : [];
  const plateMesh = shapesToMesh(shapes, spec.thickness);
  const letterMesh = letterShapes.length ? shapesToMesh(letterShapes, 0.7) : null;
  const raised = letterMesh ? lift(letterMesh, spec.thickness) : null;
  const mesh = merge([plateMesh, raised]);
  return { mesh, svg: toSvg(spec, text), stl: toSTL(mesh) };
}

function plateShapes(spec: PlateSpec): Shape[] {
  const shape = new Shape();
  if (spec.shape === "circle") {
    const r = Math.min(spec.width, spec.height) / 2;
    shape.absarc(0, 0, r, 0, Math.PI * 2, false);
    return [shape];
  }
  const w = spec.width;
  const h = spec.height;
  const r = Math.min(spec.corner, w / 2, h / 2);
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
  return [shape];
}

function textShapes(spec: PlateSpec): Shape[] {
  const face = getFont();
  const widthBudget = spec.shape === "circle" ? spec.width * 0.62 : spec.width * 0.8;
  const heightBudget = spec.shape === "circle" ? spec.height * 0.28 : spec.height * 0.46;
  const unit = face.getAdvanceWidth(spec.text, 100) / 100 || spec.text.length * 0.5;
  const fontSize = Math.max(4, Math.min(heightBudget, widthBudget / unit));
  const advance = face.getAdvanceWidth(spec.text, fontSize);
  const x = -advance / 2;
  const yDownBaseline = fontSize * 0.32;
  const otPath = face.getPath(spec.text, x, yDownBaseline, fontSize);
  return commandsToShapes(otPath.commands);
}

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
  const outers = stamped.filter((c) => c.area > 0);
  const holes = stamped.filter((c) => c.area < 0);
  const shapes: Shape[] = [];
  for (const outer of outers) {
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
  if (!shapes.length) {
    for (const item of stamped) {
      const shape = new Shape();
      draw(shape, item.cmds);
      shapes.push(shape);
    }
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
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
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
      for (let step = 1; step <= 6; step++) {
        const t = step / 6;
        pts.push(cubic(cx, cy, cmd.x1, cmd.y1, cmd.x2, cmd.y2, cmd.x, cmd.y, t));
      }
      cx = cmd.x;
      cy = cmd.y;
    } else if (cmd.type === "Q") {
      for (let step = 1; step <= 6; step++) {
        const t = step / 6;
        pts.push(quadBezier(cx, cy, cmd.x1, cmd.y1, cmd.x, cmd.y, t));
      }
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
  return {
    x: mt ** 3 * x0 + 3 * mt ** 2 * t * x1 + 3 * mt * t ** 2 * x2 + t ** 3 * x3,
    y: mt ** 3 * y0 + 3 * mt ** 2 * t * y1 + 3 * mt * t ** 2 * y2 + t ** 3 * y3,
  };
}

function quadBezier(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, t: number) {
  const mt = 1 - t;
  return { x: mt ** 2 * x0 + 2 * mt * t * x1 + t ** 2 * x2, y: mt ** 2 * y0 + 2 * mt * t * y1 + t ** 2 * y2 };
}

function contains(outer: Cmd[], hole: Cmd[]): boolean {
  const pt = sample(hole)[0];
  if (!pt) return false;
  const pts = sample(outer);
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const yi = pts[i].y;
    const yj = pts[j].y;
    const xi = pts[i].x;
    const xj = pts[j].x;
    const intersect = yi > pt.y !== yj > pt.y && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function shapesToMesh(shapes: Shape[], depth: number): Mesh {
  const positions: number[] = [];
  const indices: number[] = [];
  for (const shape of shapes) {
    const geom = new ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 6 });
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

function lift(mesh: Mesh, z: number): Mesh {
  const positions = mesh.positions.slice();
  for (let i = 2; i < positions.length; i += 3) positions[i] += z;
  return { positions, indices: mesh.indices.slice() };
}

function toSvg(spec: PlateSpec, text: string): string {
  const w = spec.shape === "circle" ? spec.width : spec.width;
  const h = spec.shape === "circle" ? spec.height : spec.height;
  const face = getFont();
  let glyph = "";
  if (text) {
    const widthBudget = spec.shape === "circle" ? w * 0.62 : w * 0.8;
    const heightBudget = spec.shape === "circle" ? h * 0.28 : h * 0.46;
    const unit = face.getAdvanceWidth(text, 100) / 100 || 1;
    const fontSize = Math.max(4, Math.min(heightBudget, widthBudget / unit));
    const advance = face.getAdvanceWidth(text, fontSize);
    const x = w / 2 - advance / 2;
    const y = h / 2 + fontSize * 0.32;
    glyph = face.getPath(text, x, y, fontSize).toPathData(2);
  }
  const outline =
    spec.shape === "circle"
      ? `<circle cx="${w / 2}" cy="${h / 2}" r="${Math.min(w, h) / 2 - 0.4}" fill="none" stroke="#111" stroke-width="0.25"/>`
      : `<rect x="0.4" y="0.4" width="${(w - 0.8).toFixed(2)}" height="${(h - 0.8).toFixed(2)}" rx="${spec.corner}" fill="none" stroke="#111" stroke-width="0.25"/>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}">
  <title>${escapeXml(text || "Layerline plate")}</title>
  <desc>Outer path is the cut. Filled glyphs are the engrave.</desc>
  ${outline}
  ${glyph ? `<path d="${glyph}" fill="#111"/>` : ""}
</svg>
`;
}

function escapeXml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function plateMetrics(mesh: Mesh) {
  return { bounds: meshBounds(mesh), volumeMm3: meshVolumeMm3(mesh) };
}
