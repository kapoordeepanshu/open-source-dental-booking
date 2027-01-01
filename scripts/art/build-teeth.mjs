// Makes public/teeth/teeth.bin, the 3D teeth on the home page.
// Run: node scripts/art/build-teeth.mjs
//
// Each shape is described by a distance function, then turned into a mesh.
// Nothing here comes from a model library, so the result is MIT like the rest.
import { writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const { min, max, abs, hypot, sqrt, sin, cos } = Math;
const clamp = (v, a = 0, b = 1) => min(max(v, a), b);
const mix = (a, b, t) => a + (b - a) * t;
const step = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const join = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };
const cut = (a, b, k) => -join(-a, b, k);
const box = (x, y, z, a, b, c, r) => {
  const [p, q, s] = [abs(x) - a + r, abs(y) - b + r, abs(z) - c + r];
  return hypot(max(p, 0), max(q, 0), max(s, 0)) + min(max(p, q, s), 0) - r;
};
const egg = (x, y, z, a, b, c) => {
  const k = hypot(x / a, y / b, z / c);
  return k < 1e-6 ? -min(a, b, c) : (k * (k - 1)) / hypot(x / (a * a), y / (b * b), z / (c * c));
};
const cone = (x, y, z, a, b, r1, r2) => {
  const d = b.map((v, i) => v - a[i]);
  const p = [x - a[0], y - a[1], z - a[2]];
  const t = clamp((p[0] * d[0] + p[1] * d[1] + p[2] * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2));
  return hypot(p[0] - d[0] * t, p[1] - d[1] * t, p[2] - d[2] * t) - mix(r1, r2, t);
};

// A back tooth: four rounded cusps around a shallow valley.
function crown(x, y, z) {
  const s = mix(0.84, 1.04, step(-0.1, 0.62, y));
  let d = box(x / s, y - 0.38, z / s, 0.66, 0.48, 0.56, 0.36);
  for (const [cx, cz, h] of [[-0.33, -0.26, 0.66], [-0.33, 0.27, 0.7], [0.33, -0.26, 0.69], [0.33, 0.27, 0.66]]) d = join(d, egg(x - cx, y - h, z - cz, 0.31, 0.33, 0.29), 0.2);
  d = cut(d, egg(x, y - 1.12, z - 0.01, 0.3, 0.32, 0.22), 0.24);
  for (const side of [-1, 1]) {
    d = cut(d, cone(x, y, z, [0, 0.55, side * 0.8], [0, 1.1, side * 0.62], 0.08, 0.11), 0.2);
    d = cut(d, cone(x, y, z, [side * 0.92, 0.75, 0], [side * 0.62, 1.1, 0], 0.05, 0.08), 0.18);
  }
  return d;
}
function molar(x, y, z) {
  const bend = 0.13 * step(-0.45, -1.5, y);
  const a = abs(x) + bend;
  const r = cone(a, y, z, [0.3, 0.05, 0], [0.49, -1.35, 0], 0.34, 0.09);
  return join(crown(x, y, z), r, 0.34);
}
// A front tooth: a curved blade that narrows at the gum.
function incisor(x, y, z) {
  const t = clamp((y + 0.1) / 1.0);
  const w = mix(0.74, 1, step(0, 0.75, t));
  const qy = y + 0.3 * x * x;
  const qz = z + 0.17 * t * t + 0.3 * x * x;
  return join(box(x / w, qy - 0.36, qz, 0.305, 0.5, mix(0.3, 0.15, t), 0.14), egg(x, y - 0.06, z - 0.02, 0.255, 0.42, 0.31), 0.22);
}
const canine = (x, y, z) => join(egg(x, y - 0.3, z + 0.16 * max(y, 0) ** 2, 0.36, 0.66, 0.34), egg(x, y - 0.12, z, 0.33, 0.42, 0.34), 0.22);

// Where each tooth stands along the jaw, from the middle outwards.
const ROW = [
  { shape: "incisor", at: 0.14, size: [1, 0.95, 1] },
  { shape: "incisor", at: 0.415, size: [0.93, 0.9, 1] },
  { shape: "canine", at: 0.69, size: [0.93, 0.88, 0.95] },
  { shape: "crown", at: 0.985, size: [0.54, 0.76, 0.7] },
  { shape: "crown", at: 1.285, size: [0.55, 0.74, 0.72] },
  { shape: "crown", at: 1.66, size: [0.8, 0.76, 0.8] },
  { shape: "crown", at: 2.11, size: [0.77, 0.72, 0.78] },
];
const R = 2.15;
const teeth = [];
for (const side of [-1, 1]) ROW.forEach((tooth, i) => {
  const a = tooth.at;
  const straight = a > 1.5;
  const x = side * (straight ? R + 0.06 * (a - 1.5) : R * sin(a));
  const z = straight ? 0.18 - (a - 1.5) * 2.35 : R * 1.18 * cos(a);
  teeth.push({ shape: tooth.shape, position: i + 1, side, x, z, turn: side * (straight ? 1.5 : a), size: tooth.size });
});

function gum(x, y, z) {
  let ring = z < 0.1 ? abs(abs(x) - R) : abs(hypot(x, z * 0.85) - R);
  let d = hypot(max(ring - 0.3, 0), max(abs(y + 0.58) - 0.3, 0)) - 0.2;
  d = cut(d, z + 1.55, 0.5);
  for (const t of teeth) {
    const [dx, dz] = [x - t.x, z - t.z];
    if (dx * dx + dz * dz > 1.3) continue;
    const [lx, lz] = [dx * cos(t.turn) - dz * sin(t.turn), dx * sin(t.turn) + dz * cos(t.turn)];
    d = join(d, t.position < 4 ? egg(lx, y + 0.2, lz, 0.4, 0.38, 0.45) : egg(lx, y + 0.2, lz, 0.62 * t.size[0] + 0.1, 0.4, 0.66 * t.size[2] + 0.06), 0.2);
  }
  return d;
}

/** Surface nets: one point per cell the surface crosses, then pulled onto it. */
function mesh(f, lo, hi, h) {
  const n = lo.map((v, i) => Math.ceil((hi[i] - v) / h) + 1);
  const at = (i, j, k) => i + n[0] * (j + n[1] * k);
  const field = new Float32Array(n[0] * n[1] * n[2]);
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) field[at(i, j, k)] = f(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
  const ids = new Int32Array(field.length).fill(-1);
  const points = [], normals = [], faces = [];
  const slope = (p) => {
    const e = h * 0.35;
    const g = [f(p[0] + e, p[1], p[2]) - f(p[0] - e, p[1], p[2]), f(p[0], p[1] + e, p[2]) - f(p[0], p[1] - e, p[2]), f(p[0], p[1], p[2] + e) - f(p[0], p[1], p[2] - e)];
    const l = sqrt(g[0] ** 2 + g[1] ** 2 + g[2] ** 2) || 1;
    return { n: g.map((v) => v / l), steep: l / (2 * e) };
  };
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    const c = [0, 1, 2, 3, 4, 5, 6, 7].map((b) => field[at(i + (b & 1), j + ((b >> 1) & 1), k + (b >> 2))]);
    const inside = c.filter((v) => v < 0).length;
    if (inside === 0 || inside === 8) continue;
    let sum = [0, 0, 0], count = 0;
    for (let a = 0; a < 8; a++) for (const bit of [1, 2, 4]) {
      const b = a | bit;
      if (a === b || c[a] < 0 === c[b] < 0) continue;
      const t = c[a] / (c[a] - c[b]);
      const pa = [a & 1, (a >> 1) & 1, a >> 2], pb = [b & 1, (b >> 1) & 1, b >> 2];
      sum = sum.map((v, x) => v + mix(pa[x], pb[x], t));
      count++;
    }
    let p = [lo[0] + (i + sum[0] / count) * h, lo[1] + (j + sum[1] / count) * h, lo[2] + (k + sum[2] / count) * h];
    for (let r = 0; r < 3; r++) { const s = slope(p); const d = clamp(f(...p) / max(s.steep, 0.3), -h / 2, h / 2); p = p.map((v, x) => v - s.n[x] * d); }
    ids[at(i, j, k)] = points.length;
    points.push(p);
    normals.push(slope(p).n);
  }
  const quad = (a, b, c, d, flip) => faces.push(...(flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d]));
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) {
    const v = field[at(i, j, k)] < 0;
    if (v !== field[at(i + 1, j, k)] < 0) quad(ids[at(i, j - 1, k - 1)], ids[at(i, j, k - 1)], ids[at(i, j, k)], ids[at(i, j - 1, k)], !v);
    if (v !== field[at(i, j + 1, k)] < 0) quad(ids[at(i - 1, j, k - 1)], ids[at(i - 1, j, k)], ids[at(i, j, k)], ids[at(i, j, k - 1)], !v);
    if (v !== field[at(i, j, k + 1)] < 0) quad(ids[at(i - 1, j - 1, k)], ids[at(i, j - 1, k)], ids[at(i, j, k)], ids[at(i - 1, j, k)], !v);
  }
  return { points, normals, faces };
}

// One file: a length, a JSON header, then positions (16-bit), normals (8-bit) and triangles (16-bit).
const SCALE = 3.2;
const parts = {
  molar: mesh(molar, [-1, -1.6, -0.95], [1, 1.2, 0.95], 0.05),
  crown: mesh(crown, [-1, -0.25, -0.9], [1, 1.2, 0.9], 0.06),
  incisor: mesh(incisor, [-0.5, -0.5, -0.7], [0.5, 1.1, 0.5], 0.045),
  canine: mesh(canine, [-0.5, -0.5, -0.6], [0.5, 1.15, 0.5], 0.045),
  gum: mesh(gum, [-3, -1.2, -2.6], [3, 0.5, 3.3], 0.11),
};
const header = { scale: SCALE, teeth, parts: {} };
const chunks = [];
let offset = 0;
const add = (array) => {
  const bytes = Buffer.from(array.buffer);
  const pad = Buffer.alloc((4 - (bytes.length % 4)) % 4);
  const start = offset;
  chunks.push(bytes, pad);
  offset += bytes.length + pad.length;
  return start;
};
for (const [name, { points, normals, faces }] of Object.entries(parts)) {
  header.parts[name] = {
    vertices: points.length,
    triangles: faces.length / 3,
    position: add(Int16Array.from(points.flat(), (v) => Math.round((v / SCALE) * 32767))),
    normal: add(Int8Array.from(normals.flat(), (v) => Math.round(v * 127))),
    index: add(Uint16Array.from(faces)),
  };
  console.log(name, points.length, "points,", faces.length / 3, "triangles");
}
let json = JSON.stringify(header);
json += " ".repeat((4 - (Buffer.byteLength(json) % 4)) % 4);
const length = Buffer.alloc(4);
length.writeUInt32LE(Buffer.byteLength(json));
const file = Buffer.concat([length, Buffer.from(json), ...chunks]);
writeFileSync(new URL("../../public/teeth/teeth.bin", import.meta.url), file);
console.log(`teeth.bin ${Math.round(file.length / 1024)} KB, ${Math.round(gzipSync(file).length / 1024)} KB compressed`);
