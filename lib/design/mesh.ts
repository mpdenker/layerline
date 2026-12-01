import { Buffer } from "buffer";

export type Mesh = { positions: number[]; indices: number[] };

export function merge(parts: Array<Mesh | null | undefined>): Mesh {
  const positions: number[] = [];
  const indices: number[] = [];
  let offset = 0;
  for (const part of parts) {
    if (!part) continue;
    positions.push(...part.positions);
    for (const index of part.indices) indices.push(index + offset);
    offset += part.positions.length / 3;
  }
  return { positions, indices };
}

type Vec = [number, number, number];

function quad(positions: number[], indices: number[], a: Vec, b: Vec, c: Vec, d: Vec) {
  const base = positions.length / 3;
  positions.push(...a, ...b, ...c, ...d);
  indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

export function box(sx: number, sy: number, sz: number, center: Vec = [0, 0, 0]): Mesh {
  const [cx, cy, cz] = center;
  const x0 = cx - sx / 2;
  const x1 = cx + sx / 2;
  const y0 = cy - sy / 2;
  const y1 = cy + sy / 2;
  const z0 = cz - sz / 2;
  const z1 = cz + sz / 2;
  const positions: number[] = [];
  const indices: number[] = [];
  const v = (x: number, y: number, z: number): Vec => [x, y, z];
  quad(positions, indices, v(x0, y0, z1), v(x1, y0, z1), v(x1, y1, z1), v(x0, y1, z1));
  quad(positions, indices, v(x0, y1, z0), v(x1, y1, z0), v(x1, y0, z0), v(x0, y0, z0));
  quad(positions, indices, v(x0, y1, z0), v(x0, y1, z1), v(x1, y1, z1), v(x1, y1, z0));
  quad(positions, indices, v(x1, y0, z0), v(x1, y0, z1), v(x0, y0, z1), v(x0, y0, z0));
  quad(positions, indices, v(x1, y0, z0), v(x1, y1, z0), v(x1, y1, z1), v(x1, y0, z1));
  quad(positions, indices, v(x0, y0, z1), v(x0, y1, z1), v(x0, y1, z0), v(x0, y0, z0));
  return { positions, indices };
}

export function cylinderZ(radius: number, height: number, segments = 48): Mesh {
  return tubeZ(radius, 0, height, segments);
}

/** Hollow (or solid, when inner is 0) prism along Z, centered at the origin. Optional arc in radians. */
export function tubeZ(
  outer: number,
  inner: number,
  height: number,
  segments = 48,
  arcStart = 0,
  arcEnd = Math.PI * 2,
): Mesh {
  const positions: number[] = [];
  const indices: number[] = [];
  const z0 = -height / 2;
  const z1 = height / 2;
  const span = arcEnd - arcStart;
  const steps = Math.max(3, Math.round((segments * span) / (Math.PI * 2)));
  const closed = Math.abs(span - Math.PI * 2) < 1e-3;

  const ring = (radius: number, z: number, step: number): Vec => {
    const a = arcStart + (span * step) / steps;
    return [Math.cos(a) * radius, Math.sin(a) * radius, z];
  };

  for (let i = 0; i < steps; i++) {
    const a0 = ring(outer, z0, i);
    const a1 = ring(outer, z0, i + 1);
    const b1 = ring(outer, z1, i + 1);
    const b0 = ring(outer, z1, i);
    quad(positions, indices, a0, a1, b1, b0);
    if (inner > 0) {
      const c0 = ring(inner, z0, i);
      const c1 = ring(inner, z0, i + 1);
      const d1 = ring(inner, z1, i + 1);
      const d0 = ring(inner, z1, i);
      quad(positions, indices, d0, d1, c1, c0);
      quad(positions, indices, b0, b1, d1, d0);
      quad(positions, indices, c0, c1, a1, a0);
    } else {
      quad(positions, indices, b0, b1, ring(0, z1, i + 1), ring(0, z1, i));
      quad(positions, indices, ring(0, z0, i), ring(0, z0, i + 1), a1, a0);
    }
  }

  if (!closed) {
    const outerA = ring(outer, z0, 0);
    const outerB = ring(outer, z1, 0);
    const innerA = ring(inner, z0, 0);
    const innerB = ring(inner, z1, 0);
    const outerC = ring(outer, z0, steps);
    const outerD = ring(outer, z1, steps);
    const innerC = ring(inner, z0, steps);
    const innerD = ring(inner, z1, steps);
    quad(positions, indices, outerA, outerB, innerB, innerA);
    quad(positions, indices, outerD, outerC, innerC, innerD);
  }

  return { positions, indices };
}

export function sphere(radius: number, center: Vec = [0, 0, 0], segments = 24): Mesh {
  const positions: number[] = [];
  const indices: number[] = [];
  const stacks = segments;
  const slices = segments;
  for (let stack = 0; stack < stacks; stack++) {
    const v0 = stack / stacks;
    const v1 = (stack + 1) / stacks;
    const phi0 = v0 * Math.PI;
    const phi1 = v1 * Math.PI;
    for (let slice = 0; slice < slices; slice++) {
      const u0 = slice / slices;
      const u1 = (slice + 1) / slices;
      const theta0 = u0 * Math.PI * 2;
      const theta1 = u1 * Math.PI * 2;
      const p = (phi: number, theta: number): Vec => [
        center[0] + radius * Math.sin(phi) * Math.cos(theta),
        center[1] + radius * Math.sin(phi) * Math.sin(theta),
        center[2] + radius * Math.cos(phi),
      ];
      const a = p(phi0, theta0);
      const b = p(phi0, theta1);
      const c = p(phi1, theta1);
      const d = p(phi1, theta0);
      if (stack !== 0) quad(positions, indices, a, d, c, b);
      else {
        const base = positions.length / 3;
        positions.push(...a, ...c, ...d);
        indices.push(base, base + 1, base + 2);
      }
    }
  }
  return { positions, indices };
}

export function coneZ(radius: number, height: number, center: Vec = [0, 0, 0], segments = 32): Mesh {
  const positions: number[] = [];
  const indices: number[] = [];
  const z0 = center[2] - height / 2;
  const z1 = center[2] + height / 2;
  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * Math.PI * 2;
    const a1 = ((i + 1) / segments) * Math.PI * 2;
    const p0: Vec = [center[0] + Math.cos(a0) * radius, center[1] + Math.sin(a0) * radius, z0];
    const p1: Vec = [center[0] + Math.cos(a1) * radius, center[1] + Math.sin(a1) * radius, z0];
    const apex: Vec = [center[0], center[1], z1];
    const base = positions.length / 3;
    positions.push(...p0, ...p1, ...apex);
    indices.push(base, base + 1, base + 2);
    const mid: Vec = [center[0], center[1], z0];
    const b = positions.length / 3;
    positions.push(...p1, ...p0, ...mid);
    indices.push(b, b + 1, b + 2);
  }
  return { positions, indices };
}

export function translate(mesh: Mesh, offset: Vec): Mesh {
  const positions = mesh.positions.slice();
  for (let i = 0; i < positions.length; i += 3) {
    positions[i] += offset[0];
    positions[i + 1] += offset[1];
    positions[i + 2] += offset[2];
  }
  return { positions, indices: mesh.indices.slice() };
}

export function rotateY(mesh: Mesh, radians: number): Mesh {
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const positions = mesh.positions.slice();
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i];
    const z = positions[i + 2];
    positions[i] = x * cos + z * sin;
    positions[i + 2] = -x * sin + z * cos;
  }
  return { positions, indices: mesh.indices.slice() };
}

export function rotateX(mesh: Mesh, radians: number): Mesh {
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const positions = mesh.positions.slice();
  for (let i = 0; i < positions.length; i += 3) {
    const y = positions[i + 1];
    const z = positions[i + 2];
    positions[i + 1] = y * cos - z * sin;
    positions[i + 2] = y * sin + z * cos;
  }
  return { positions, indices: mesh.indices.slice() };
}

export function rotateZ(mesh: Mesh, radians: number): Mesh {
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const positions = mesh.positions.slice();
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i];
    const y = positions[i + 1];
    positions[i] = x * cos - y * sin;
    positions[i + 1] = x * sin + y * cos;
  }
  return { positions, indices: mesh.indices.slice() };
}

export function scaleMesh(mesh: Mesh, factor: number): Mesh {
  if (factor === 1) return mesh;
  const positions = mesh.positions.map((value) => value * factor);
  return { positions, indices: mesh.indices.slice() };
}

/** Place a Z-aligned mesh onto X or Y. */
export function along(mesh: Mesh, axis: "x" | "y" | "z"): Mesh {
  if (axis === "z") return mesh;
  if (axis === "x") return rotateY(mesh, Math.PI / 2);
  return rotateX(mesh, -Math.PI / 2);
}

export function signedVolumeMm3(mesh: Mesh): number {
  let volume = 0;
  const p = mesh.positions;
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const ia = mesh.indices[i] * 3;
    const ib = mesh.indices[i + 1] * 3;
    const ic = mesh.indices[i + 2] * 3;
    const ax = p[ia];
    const ay = p[ia + 1];
    const az = p[ia + 2];
    const bx = p[ib];
    const by = p[ib + 1];
    const bz = p[ib + 2];
    const cx = p[ic];
    const cy = p[ic + 1];
    const cz = p[ic + 2];
    volume += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }
  return volume / 6;
}

export function meshVolumeMm3(mesh: Mesh): number {
  return Math.abs(signedVolumeMm3(mesh));
}

export function meshBounds(mesh: Mesh): { x: number; y: number; z: number; min: Vec; max: Vec } {
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < mesh.positions.length; i += 3) {
    minX = Math.min(minX, mesh.positions[i]);
    minY = Math.min(minY, mesh.positions[i + 1]);
    minZ = Math.min(minZ, mesh.positions[i + 2]);
    maxX = Math.max(maxX, mesh.positions[i]);
    maxY = Math.max(maxY, mesh.positions[i + 1]);
    maxZ = Math.max(maxZ, mesh.positions[i + 2]);
  }
  return {
    x: round1(maxX - minX),
    y: round1(maxY - minY),
    z: round1(maxZ - minZ),
    min: [minX, minY, minZ],
    max: [maxX, maxY, maxZ],
  };
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function toSTL(mesh: Mesh): Buffer {
  const triangles = mesh.indices.length / 3;
  const buffer = Buffer.alloc(84 + triangles * 50);
  buffer.write("Layerline parametric STL", 0, "ascii");
  buffer.writeUInt32LE(triangles, 80);
  const p = mesh.positions;
  let offset = 84;
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const ia = mesh.indices[i] * 3;
    const ib = mesh.indices[i + 1] * 3;
    const ic = mesh.indices[i + 2] * 3;
    const ax = p[ia];
    const ay = p[ia + 1];
    const az = p[ia + 2];
    const bx = p[ib];
    const by = p[ib + 1];
    const bz = p[ib + 2];
    const cx = p[ic];
    const cy = p[ic + 1];
    const cz = p[ic + 2];
    const ux = bx - ax;
    const uy = by - ay;
    const uz = bz - az;
    const vx = cx - ax;
    const vy = cy - ay;
    const vz = cz - az;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    buffer.writeFloatLE(nx, offset);
    buffer.writeFloatLE(ny, offset + 4);
    buffer.writeFloatLE(nz, offset + 8);
    const coords = [ax, ay, az, bx, by, bz, cx, cy, cz];
    for (let c = 0; c < 9; c++) buffer.writeFloatLE(coords[c], offset + 12 + c * 4);
    buffer.writeUInt16LE(0, offset + 48);
    offset += 50;
  }
  return buffer;
}

export function geometryToMesh(position: ArrayLike<number>, index: ArrayLike<number> | null): Mesh {
  const positions = Array.from(position);
  if (!index) {
    const indices = positions.map((_, i) => i / 3).filter((_, i) => i % 3 === 0);
    const rebuilt: number[] = [];
    for (let i = 0; i < positions.length / 3; i++) rebuilt.push(i);
    return { positions, indices: rebuilt };
  }
  return { positions, indices: Array.from(index) };
}
