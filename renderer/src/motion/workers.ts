// اپنے کام میں لگے انسان: ہر پیشے کا اپنا لباس، اوزار اور پیچھے کی چیز، تاکہ دور سے بھی پہچانا جائے۔
// ہر پیشہ تین جڑی ہوئی شکلیں ہیں (جسم، ہلتا ہوا ہاتھ، روشن چیزیں)، اس لیے درجنوں لوگ بھی ہلکے رہتے ہیں۔
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

type P3 = [number, number, number];
export interface Worker { body: THREE.BufferGeometry; hand: THREE.BufferGeometry; glow: THREE.BufferGeometry | null }
/** ہاتھ کندھے کے گرد گھومتا ہے */
export const SHOULDER: P3 = [0.235, 1.36, -0.5];

class Kit {
  body: THREE.BufferGeometry[] = [];
  hand: THREE.BufferGeometry[] = [];
  glow: THREE.BufferGeometry[] = [];
  into: "body" | "hand" | "glow" = "body";

  add(g: THREE.BufferGeometry, color: string, pos: P3 = [0, 0, 0], rot: P3 = [0, 0, 0], scale: P3 = [1, 1, 1], heat = 1) {
    const flat = g.index ? g.toNonIndexed() : g;
    flat.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...scale)));
    flat.deleteAttribute("uv");
    const c = new THREE.Color(color).multiplyScalar(heat);
    const n = flat.attributes.position.count;
    flat.setAttribute("color", new THREE.BufferAttribute(new Float32Array(Array.from({ length: n * 3 }, (_, i) => [c.r, c.g, c.b][i % 3])), 3));
    this[this.into].push(flat);
    return this;
  }
  box(size: P3, color: string, pos: P3, rot: P3 = [0, 0, 0], heat = 1) { return this.add(new THREE.BoxGeometry(...size), color, pos, rot, [1, 1, 1], heat); }
  ball(r: number, color: string, pos: P3, scale: P3 = [1, 1, 1], heat = 1) { return this.add(new THREE.SphereGeometry(r, 18, 14), color, pos, [0, 0, 0], scale, heat); }
  rod(a: P3, b: P3, r: number, color: string, r2 = r, heat = 1) {
    const [A, B] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
    const g = new THREE.CylinderGeometry(r2, r, A.distanceTo(B), 12);
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()));
    const m = A.add(B).multiplyScalar(0.5);
    return this.add(g, color, [m.x, m.y, m.z], [e.x, e.y, e.z], [1, 1, 1], heat);
  }
  limb(a: P3, b: P3, r: number, color: string, r2 = r) { return this.rod(a, b, r, color, r2).ball(r, color, a).ball(r2, color, b); }
  ring(r: number, tube: number, color: string, pos: P3, rot: P3 = [0, 0, 0], arc = Math.PI * 2, heat = 1) { return this.add(new THREE.TorusGeometry(r, tube, 10, 36, arc), color, pos, rot, [1, 1, 1], heat); }
  disc(r: number, h: number, color: string, pos: P3, rot: P3 = [0, 0, 0], heat = 1) { return this.add(new THREE.CylinderGeometry(r, r, h, 30), color, pos, rot, [1, 1, 1], heat); }
  done(): Worker {
    return { body: mergeGeometries(this.body)!, hand: mergeGeometries(this.hand)!, glow: this.glow.length ? mergeGeometries(this.glow) : null };
  }
}

const Z = -0.5; // انسان میز کے پیچھے
interface Look { top: string; sleeve?: string; pants?: string; skin?: string; hair?: string; long?: boolean; beard?: boolean; bare?: boolean; coat?: boolean; bald?: boolean }

/** انسان: قدرتی تناسب، نرم کندھے؛ دایاں بازو الگ (ہلتا ہے) */
function human(k: Kit, o: Look) {
  const skin = o.skin ?? "#B98560";
  const hair = o.hair ?? "#1B120D";
  const pants = o.pants ?? "#2A2C36";
  const sleeve = o.sleeve ?? o.top;
  // کرسی پر بیٹھا: رانیں آگے، پنڈلیاں نیچے
  for (const s of [-1, 1]) {
    k.limb([s * 0.1, 0.84, Z], [s * 0.13, 0.76, Z + 0.4], 0.088, pants, 0.07).limb([s * 0.13, 0.76, Z + 0.4], [s * 0.14, 0.3, Z + 0.36], 0.066, pants, 0.05);
    k.add(new THREE.SphereGeometry(0.08, 12, 8), "#17110D", [s * 0.14, 0.25, Z + 0.43], [0, 0, 0], [0.8, 0.6, 1.6]);
    k.box([0.05, 1.42, 0.05], "#4E2F18", [s * 0.27, 0.71, Z - 0.24]).box([0.05, 0.72, 0.05], "#4E2F18", [s * 0.27, 0.36, Z + 0.2]);
  }
  k.box([0.62, 0.06, 0.5], "#7A4B28", [0, 0.73, Z - 0.02]).box([0.56, 0.2, 0.04], "#7A4B28", [0, 1.3, Z - 0.24]).box([0.56, 0.1, 0.04], "#7A4B28", [0, 1.06, Z - 0.24]).box([0.52, 0.04, 0.05], "#4E2F18", [0, 0.2, Z + 0.4]);
  const torso = [[0.001, 0], [0.155, 0.01], [0.16, 0.08], [0.142, 0.22], [0.165, 0.38], [0.19, 0.5], [0.175, 0.57], [0.11, 0.615], [0.06, 0.64], [0.001, 0.645]].map(([x, y]) => new THREE.Vector2(x, y));
  k.add(new THREE.LatheGeometry(torso, 28), o.top, [0, 0.82, Z], [0, 0, 0], [1.22, 1, 0.78]);
  if (o.coat) k.add(new THREE.CylinderGeometry(0.17, 0.235, 0.46, 24, 1, true), o.top, [0, 0.7, Z], [0, 0, 0], [1.15, 1, 0.85]);
  // بایاں بازو میز پر
  k.limb([-0.235, 1.36, Z], [-0.31, 1.1, Z + 0.1], 0.062, sleeve, 0.052).limb([-0.31, 1.1, Z + 0.1], [-0.2, 0.96, Z + 0.36], 0.048, o.bare ? skin : sleeve, 0.036).ball(0.046, skin, [-0.19, 0.95, Z + 0.4], [1, 0.8, 1.25]);
  // سر
  k.rod([0, 1.42, Z], [0, 1.54, Z + 0.01], 0.056, skin, 0.05);
  k.ball(0.128, skin, [0, 1.655, Z + 0.015], [0.86, 1.12, 0.96]).ball(0.075, skin, [0, 1.585, Z + 0.045], [0.95, 0.75, 1]);
  k.ball(0.018, skin, [0, 1.645, Z + 0.143], [0.85, 1.3, 1.1]);
  for (const s of [-1, 1]) {
    k.ball(0.026, skin, [s * 0.112, 1.65, Z + 0.01], [0.5, 1.2, 0.8]).ball(0.0135, "#140D0A", [s * 0.044, 1.672, Z + 0.13], [1.1, 1, 0.6]);
    k.box([0.042, 0.009, 0.012], hair, [s * 0.045, 1.703, Z + 0.131], [0, s * 0.25, -s * 0.08]);
  }
  k.box([0.05, 0.007, 0.01], "#7E4A3A", [0, 1.593, Z + 0.128]);
  if (!o.bald) k.add(new THREE.SphereGeometry(0.137, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), hair, [0, 1.685, Z - 0.006], [-0.32, 0, 0], [0.9, 1.02, 1]);
  if (o.long) k.ball(0.12, hair, [0, 1.6, Z - 0.075], [1.05, 1.5, 0.62]);
  if (o.beard) k.ball(0.084, hair, [0, 1.572, Z + 0.05], [0.98, 0.8, 0.98]);
  // دایاں بازو: مرکز کندھا
  k.into = "hand";
  k.limb([0, 0, 0], [0.085, -0.25, 0.1], 0.062, sleeve, 0.052).limb([0.085, -0.25, 0.1], [0, -0.33, 0.36], 0.048, o.bare ? skin : sleeve, 0.036).ball(0.046, skin, [-0.01, -0.33, 0.4], [1, 0.8, 1.25]);
  k.into = "body";
}

function desk(k: Kit, color = "#7A4B28") {
  k.box([1.55, 0.06, 0.72], color, [0, 0.86, 0.06]).box([1.45, 0.1, 0.03], "#5C371C", [0, 0.79, 0.38]);
  for (const x of [-0.7, 0.7]) for (const z of [-0.24, 0.36]) k.box([0.07, 0.84, 0.07], "#4E2F18", [x, 0.42, z]);
}
const HAND: P3 = [0, -0.33, 0.42]; // ہاتھ میں پکڑی چیز یہاں سے
const screen = (k: Kit, w: number, h: number, pos: P3, lines: string[]) => {
  k.box([w + 0.08, h + 0.08, 0.05], "#1A1B20", pos).rod([pos[0], 0, pos[2]], [pos[0], pos[1] - h / 2, pos[2]], 0.035, "#2B2C33");
  k.into = "glow";
  k.box([w, h, 0.012], "#0E2433", [pos[0], pos[1], pos[2] + 0.028]);
  lines.forEach((c, i) => {
    const len = w * (0.25 + ((i * 37) % 60) / 100);
    k.box([len, h * 0.045, 0.008], c, [pos[0] - w * 0.44 + len / 2 + ((i % 3) * w) / 16, pos[1] + h * (0.4 - (i * 0.8) / Math.max(1, lines.length - 1)), pos[2] + 0.038], [0, 0, 0], 1.25);
  });
  k.into = "body";
};
const books = (k: Kit, x: number, z = 0.1) => ["#7A2424", "#1F4B40", "#B37A2A"].forEach((c, i) => k.box([0.3, 0.055, 0.22], c, [x + i * 0.012, 0.92 + i * 0.056, z], [0, i * 0.22 - 0.15, 0]));

const MAKE: Record<string, (k: Kit) => void> = {
  doctor(k) {
    human(k, { top: "#CFCCC4", coat: true, pants: "#3D5A6C" }); desk(k, "#A89F8D");
    k.ring(0.1, 0.014, "#23262B", [0, 1.42, Z + 0.06], [1.25, 0, 0]).rod([0.06, 1.36, Z + 0.14], [0.05, 1.18, Z + 0.155], 0.011, "#23262B").disc(0.028, 0.018, "#C9CDD2", [0.05, 1.16, Z + 0.16], [1.45, 0, 0]);
    k.box([1.02, 0.86, 0.06], "#D3CFC4", [-0.78, 1.62, Z - 0.42]).rod([-0.78, 0, Z - 0.42], [-0.78, 1.2, Z - 0.42], 0.03, "#B9B9B9");
    k.into = "glow"; k.box([0.56, 0.17, 0.02], "#D3202A", [-0.78, 1.62, Z - 0.38], [0, 0, 0], 1.3).box([0.17, 0.56, 0.02], "#D3202A", [-0.78, 1.62, Z - 0.379], [0, 0, 0], 1.3); k.into = "body";
    k.box([0.3, 0.012, 0.4], "#8A5A30", [0.02, 0.9, 0.08], [0, 0.15, 0]).box([0.26, 0.012, 0.34], "#FBF8EF", [0.02, 0.908, 0.08], [0, 0.15, 0]).box([0.34, 0.2, 0.2], "#B3262C", [0.5, 1, 0.05]).box([0.13, 0.04, 0.01], "#FFFFFF", [0.5, 1, 0.156]).box([0.04, 0.13, 0.01], "#FFFFFF", [0.5, 1, 0.156]);
    k.into = "hand"; k.rod(HAND, [-0.03, -0.42, 0.5], 0.012, "#2B4C8C");
  },
  teacher(k) {
    human(k, { top: "#8C2F39", pants: "#33261F", long: true, skin: "#C08F6B" }); desk(k);
    k.box([1.9, 1.16, 0.06], "#6B4323", [0, 1.95, Z - 0.5]).box([1.76, 1.02, 0.03], "#1F4A38", [0, 1.95, Z - 0.462]);
    [[-0.5, 2.24, 0.5], [-0.42, 2.08, 0.66], [0.55, 2.2, 0.42], [0.55, 1.74, 0.5], [-0.55, 1.78, 0.4]].forEach(([x, y, w]) => k.box([w, 0.032, 0.01], "#F4F1E4", [x, y, Z - 0.442]));
    k.ring(0.11, 0.013, "#F4F1E4", [0.55, 1.96, Z - 0.442]);
    for (const x of [-0.85, 0.85]) k.box([0.06, 1.4, 0.06], "#5A3719", [x, 0.7, Z - 0.5]);
    books(k, -0.5); k.ball(0.06, "#B7271F", [0.52, 0.95, 0.1]).rod([0.52, 0.99, 0.1], [0.53, 1.04, 0.1], 0.008, "#3E2A14");
    k.into = "hand"; k.rod(HAND, [0.22, 0.2, 0.36], 0.012, "#E5C48C");
  },
  farmer(k) {
    human(k, { top: "#6E7F45", pants: "#6B5233", skin: "#9C6A45", bare: true, beard: true }); desk(k, "#8A6238");
    k.disc(0.27, 0.018, "#D9B667", [0, 1.75, Z]).add(new THREE.ConeGeometry(0.15, 0.2, 22), "#CDA653", [0, 1.84, Z]);
    for (const [x, c] of [[-0.48, "#D9742A"], [0.46, "#5F8A34"]] as const) {
      k.box([0.46, 0.2, 0.36], "#9C6C3C", [x, 0.99, 0.08]);
      for (let i = 0; i < 9; i++) k.ball(0.068, c, [x - 0.14 + (i % 3) * 0.14, 1.12, -0.04 + Math.floor(i / 3) * 0.12]);
    }
    for (let i = 0; i < 26; i++) {
      const [x, z] = [-1 + (i % 13) * 0.165, Z - 0.45 - (i > 12 ? 0.22 : 0)];
      const h = 1.15 + ((i * 53) % 40) / 100;
      k.rod([x, 0, z], [x + ((i * 31) % 20) / 160 - 0.06, h, z], 0.011, "#C79A3F").ball(0.036, "#E7BE59", [x + ((i * 31) % 20) / 160 - 0.06, h + 0.08, z], [0.8, 2.6, 0.8]);
    }
    k.into = "hand"; k.ball(0.066, "#D9742A", [-0.01, -0.28, 0.44]);
  },
  engineer(k) {
    human(k, { top: "#E07A22", sleeve: "#34506B", pants: "#2F3B4C" }); desk(k);
    k.add(new THREE.SphereGeometry(0.155, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), "#F2BC1B", [0, 1.7, Z], [0, 0, 0], [0.95, 0.95, 1.08]).disc(0.17, 0.016, "#F2BC1B", [0, 1.705, Z + 0.03]);
    k.box([0.5, 0.05, 0.02], "#F4F0D8", [0, 1.15, Z + 0.135]);
    const gear = (x: number, y: number, z: number, r: number, c: string) => {
      k.ring(r, r * 0.2, c, [x, y, z]).disc(r * 0.26, r * 0.34, c, [x, y, z], [Math.PI / 2, 0, 0]);
      for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; k.box([r * 0.26, r * 0.26, r * 0.34], c, [x + Math.cos(a) * r * 1.24, y + Math.sin(a) * r * 1.24, z], [0, 0, a]); }
      for (let i = 0; i < 3; i++) k.box([r * 1.9, r * 0.16, r * 0.2], c, [x, y, z], [0, 0, (i * Math.PI) / 3]);
    };
    gear(-0.72, 1.62, Z - 0.42, 0.46, "#B98A42"); gear(0.2, 2.18, Z - 0.46, 0.3, "#8E9299"); k.box([0.1, 1.6, 0.08], "#4A4D55", [-0.72, 0.8, Z - 0.5]).box([0.08, 2.1, 0.08], "#4A4D55", [0.2, 1.05, Z - 0.54]);
    k.box([0.72, 0.012, 0.44], "#2C5E8E", [-0.24, 0.9, 0.08], [0, 0.1, 0]); for (let i = 0; i < 4; i++) k.box([0.6 - i * 0.1, 0.006, 0.012], "#DCE9F2", [-0.26, 0.909, -0.05 + i * 0.09], [0, 0.1, 0]);
    k.into = "hand"; k.rod(HAND, [-0.02, -0.14, 0.56], 0.02, "#AEB4BB").box([0.09, 0.06, 0.04], "#AEB4BB", [-0.02, -0.11, 0.58]);
  },
  chef(k) {
    human(k, { top: "#D2CEC5", pants: "#2B2B31", skin: "#C2946F" }); desk(k, "#9A9DA3");
    k.rod([0, 1.72, Z], [0, 1.92, Z], 0.115, "#DAD6CC", 0.12); for (let i = 0; i < 6; i++) k.ball(0.085, "#DAD6CC", [Math.cos(i * 1.047) * 0.075, 1.96, Z + Math.sin(i * 1.047) * 0.075]);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) k.ball(0.014, "#2A2A2A", [s * 0.05, 1.32 - i * 0.09, Z + 0.15]);
    k.box([1.3, 1.5, 0.5], "#7C3B26", [-0.62, 0.95, Z - 0.6]).add(new THREE.CylinderGeometry(0.36, 0.36, 0.06, 26), "#2A130B", [-0.62, 1.12, Z - 0.35], [Math.PI / 2, 0, 0]);
    k.into = "glow"; k.ball(0.25, "#FF7A1E", [-0.62, 1.04, Z - 0.34], [1, 0.7, 0.25], 1.7).ball(0.13, "#FFD36B", [-0.62, 0.99, Z - 0.29], [1, 0.8, 0.3], 1.9); k.into = "body";
    k.rod([0.45, 0.89, 0.05], [0.45, 1.09, 0.05], 0.17, "#B9BEC4").disc(0.16, 0.01, "#C8641E", [0.45, 1.085, 0.05]); for (let i = 0; i < 3; i++) k.ball(0.095, "#C98B45", [-0.55 + i * 0.17, 0.94, 0.14], [1.1, 0.75, 1.5]);
    k.into = "hand"; k.rod(HAND, [0.06, -0.5, 0.62], 0.014, "#8A5A30").ball(0.04, "#8A5A30", [0.07, -0.52, 0.64], [1, 0.5, 1.2]);
  },
  lawyer(k) {
    human(k, { top: "#1C1A20", coat: true, pants: "#1C1A20", hair: "#3A3A3C", skin: "#C49A7A" }); desk(k, "#5E3218");
    k.box([0.05, 0.16, 0.02], "#F7F4EC", [-0.03, 1.34, Z + 0.15], [0.1, 0, 0.12]).box([0.05, 0.16, 0.02], "#F7F4EC", [0.03, 1.34, Z + 0.15], [0.1, 0, -0.12]);
    k.rod([-0.75, 0, Z - 0.4], [-0.75, 2.3, Z - 0.4], 0.035, "#C99A4B").disc(0.24, 0.08, "#C99A4B", [-0.75, 0.04, Z - 0.4]).rod([-1.3, 2.12, Z - 0.4], [-0.2, 2.3, Z - 0.4], 0.025, "#C99A4B").ball(0.06, "#C99A4B", [-0.75, 2.33, Z - 0.4]);
    for (const [x, y] of [[-1.3, 2.12], [-0.2, 2.3]]) { for (const s of [-1, 1]) k.rod([x, y, Z - 0.4], [x + s * 0.2, y - 0.5, Z - 0.4], 0.007, "#C99A4B"); k.add(new THREE.SphereGeometry(0.23, 20, 8, 0, Math.PI * 2, Math.PI * 0.62, Math.PI * 0.38), "#C99A4B", [x, y - 0.42, Z - 0.4]); }
    books(k, 0.52); k.disc(0.09, 0.03, "#4A2510", [0.02, 0.905, 0.12]);
    k.into = "hand"; k.rod(HAND, [-0.05, -0.32, 0.66], 0.014, "#7A4424").rod([-0.05, -0.39, 0.67], [-0.05, -0.25, 0.67], 0.045, "#7A4424");
  },
  programmer(k) {
    human(k, { top: "#2F5D8C", pants: "#25272E", hair: "#1A1512" }); desk(k, "#8A5D34");
    k.ring(0.137, 0.017, "#17181C", [0, 1.68, Z], [0, 0, 0], Math.PI); for (const s of [-1, 1]) k.disc(0.045, 0.04, "#17181C", [s * 0.128, 1.655, Z], [0, 0, Math.PI / 2]);
    screen(k, 1.02, 0.66, [-0.72, 1.86, Z - 0.42], ["#7CE08A", "#F0C35A", "#7CC4F0", "#7CE08A", "#EE8A6C", "#7CC4F0", "#7CE08A"]); screen(k, 0.86, 0.6, [0.6, 1.98, Z - 0.46], ["#7CC4F0", "#7CE08A", "#F0C35A", "#7CC4F0", "#7CE08A"]);
    k.box([0.56, 0.02, 0.2], "#2A2C33", [-0.02, 0.9, 0.0]).rod([0.55, 0.89, 0.15], [0.55, 1.0, 0.15], 0.045, "#E9E2D2");
    for (let i = 0; i < 10; i++) k.box([0.04, 0.012, 0.05], "#C9CCD2", [-0.25 + i * 0.051, 0.914, 0.02]);
  },
  scientist(k) {
    human(k, { top: "#CDD0CD", coat: true, pants: "#3B4657", long: true, skin: "#CDA27F", hair: "#3B2416" }); desk(k, "#B9BDC0");
    k.box([0.23, 0.05, 0.03], "#3E8FB0", [0, 1.675, Z + 0.135]);
    k.box([1.7, 0.05, 0.3], "#6B4323", [0, 1.62, Z - 0.5]).box([1.7, 0.05, 0.3], "#6B4323", [0, 2.12, Z - 0.5]); for (const x of [-0.85, 0.85]) k.box([0.05, 2.4, 0.3], "#6B4323", [x, 1.2, Z - 0.5]);
    k.into = "glow"; ["#38B48E", "#E2574C", "#4E8FE0", "#EDB03A", "#A066D3", "#38B48E", "#EDB03A", "#E2574C"].forEach((c, i) => { const [x, y] = [-0.63 + (i % 4) * 0.42, i < 4 ? 1.73 : 2.23]; k.ball(0.1, c, [x, y, Z - 0.46], [1, 0.9, 1], 0.95).rod([x, y + 0.07, Z - 0.46], [x, y + 0.22, Z - 0.46], 0.032, "#CFE6E2", 0.032, 0.5); }); k.into = "body";
    k.rod([-0.5, 0.89, 0.05], [-0.5, 1.2, -0.03], 0.03, "#2A2C31").rod([-0.5, 1.05, 0.1], [-0.5, 1.3, -0.02], 0.045, "#D9DCDF").box([0.24, 0.03, 0.26], "#2A2C31", [-0.5, 0.9, 0.08]).box([0.17, 0.02, 0.17], "#2A2C31", [-0.5, 1.0, 0.13]);
    k.into = "glow"; k.add(new THREE.ConeGeometry(0.1, 0.17, 20), "#38B48E", [0.48, 0.98, 0.1], [0, 0, 0], [1, 1, 1], 1.05); k.into = "body"; k.rod([0.48, 1.05, 0.1], [0.48, 1.18, 0.1], 0.03, "#DCEBE8");
    k.into = "hand"; k.rod([0, -0.36, 0.44], [0, -0.15, 0.46], 0.026, "#E2574C");
  },
  artist(k) {
    human(k, { top: "#E9DFC8", sleeve: "#E9DFC8", pants: "#4B3A56", skin: "#B98560", beard: true }); desk(k);
    k.add(new THREE.SphereGeometry(0.17, 20, 12), "#A8323A", [0.03, 1.79, Z - 0.01], [0, 0, 0.18], [1.05, 0.36, 1.05]).box([0.3, 0.44, 0.02], "#8C5A2B", [0, 1.08, Z + 0.14]);
    for (const s of [-1, 1]) k.rod([-0.7 + s * 0.42, 0, Z - 0.42], [-0.7 + s * 0.08, 2.5, Z - 0.52], 0.028, "#8A5A30"); k.box([1.12, 0.86, 0.05], "#F2EAD6", [-0.7, 1.66, Z - 0.4]);
    k.box([1.02, 0.4, 0.012], "#F0A24A", [-0.7, 1.86, Z - 0.37]).box([1.02, 0.36, 0.012], "#2F6E7E", [-0.7, 1.48, Z - 0.37]).disc(0.11, 0.014, "#FFE08A", [-0.55, 1.84, Z - 0.362], [Math.PI / 2, 0, 0]).add(new THREE.ConeGeometry(0.28, 0.3, 4), "#5B4A6E", [-0.92, 1.78, Z - 0.365], [0, 0.78, 0], [1, 1, 0.05]);
    ["#C8322B", "#E9A92C", "#2F7E9E", "#3C8F4E", "#F1EBDD"].forEach((c, i) => k.rod([-0.55 + i * 0.13, 0.89, 0.12], [-0.55 + i * 0.13, 0.98, 0.12], 0.045, c)); k.add(new THREE.CylinderGeometry(0.17, 0.17, 0.014, 26), "#A8753F", [0.42, 0.91, 0.08], [0, 0, 0], [1.3, 1, 1]);
    k.into = "hand"; k.rod(HAND, [-0.1, -0.12, 0.6], 0.011, "#C99A5B").ball(0.02, "#C8322B", [-0.11, -0.1, 0.61], [1, 1.8, 1]);
  },
  tailor(k) {
    human(k, { top: "#3F6F5E", pants: "#2C2A2A", skin: "#AF7C57", hair: "#5C5B5A" }); desk(k);
    const dress = [[0.001, 0], [0.42, 0.02], [0.3, 0.4], [0.17, 0.78], [0.2, 1.08], [0.13, 1.24], [0.001, 1.26]].map(([x, y]) => new THREE.Vector2(x, y));
    k.add(new THREE.LatheGeometry(dress, 26), "#C2242C", [-0.78, 0.75, Z - 0.4]).rod([-0.78, 0, Z - 0.4], [-0.78, 0.8, Z - 0.4], 0.03, "#6B4323").disc(0.2, 0.03, "#6B4323", [-0.78, 0.02, Z - 0.4]).rod([-0.78, 2, Z - 0.4], [-0.78, 2.1, Z - 0.4], 0.05, "#E3CFA8");
    k.box([0.5, 0.05, 0.2], "#1A1A1D", [0.4, 0.91, 0.08]).box([0.09, 0.3, 0.12], "#1A1A1D", [0.58, 1.05, 0.08]).box([0.42, 0.09, 0.11], "#1A1A1D", [0.42, 1.2, 0.08]).box([0.07, 0.16, 0.09], "#1A1A1D", [0.24, 1.1, 0.08]).disc(0.1, 0.03, "#C99A4B", [0.66, 1.14, 0.08], [0, 0, Math.PI / 2]).box([0.7, 0.014, 0.42], "#D9A63A", [-0.3, 0.9, 0.12], [0, 0.1, 0]);
    k.into = "hand"; k.rod(HAND, [0, -0.38, 0.54], 0.007, "#E8E8E8");
  },
  mechanic(k) {
    human(k, { top: "#3A4F78", pants: "#3A4F78", skin: "#A87550", beard: true }); desk(k, "#5D5148");
    k.add(new THREE.SphereGeometry(0.142, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), "#B7302B", [0, 1.7, Z]).box([0.16, 0.014, 0.14], "#B7302B", [0, 1.715, Z + 0.16]);
    const wheel = (x: number, y: number, z: number, r: number) => { k.ring(r, r * 0.2, "#1B1B1D", [x, y, z]).ring(r * 0.78, r * 0.05, "#C4C8CD", [x, y, z]).disc(r * 0.14, 0.09, "#C4C8CD", [x, y, z], [Math.PI / 2, 0, 0]); for (let i = 0; i < 6; i++) k.box([r * 1.55, 0.014, 0.014], "#C4C8CD", [x, y, z], [0, 0, (i * Math.PI) / 6]); };
    wheel(-1.12, 0.46, Z - 0.42, 0.38); wheel(-0.02, 0.46, Z - 0.42, 0.38);
    k.rod([-1.12, 0.46, Z - 0.42], [-0.92, 1.2, Z - 0.42], 0.035, "#C4C8CD").rod([-0.92, 1.0, Z - 0.42], [-0.3, 0.9, Z - 0.42], 0.05, "#B7302B").add(new THREE.SphereGeometry(0.24, 18, 12), "#B7302B", [-0.68, 1.06, Z - 0.42], [0, 0, 0.1], [1.35, 0.62, 0.62]).box([0.56, 0.1, 0.22], "#1B1B1D", [-0.2, 1.0, Z - 0.42], [0, 0, 0.06]).box([0.36, 0.36, 0.26], "#8E9299", [-0.56, 0.62, Z - 0.42]).rod([-1.02, 1.25, Z - 0.62], [-0.9, 1.25, Z - 0.2], 0.02, "#1B1B1D");
    k.box([0.42, 0.18, 0.22], "#C4312B", [0.46, 0.98, 0.08]).box([0.44, 0.02, 0.05], "#2A2A2D", [0.46, 1.1, 0.08]).rod([-0.5, 0.9, 0.12], [-0.2, 0.9, 0.18], 0.017, "#AEB4BB");
    k.into = "hand"; k.rod(HAND, [-0.02, -0.12, 0.58], 0.018, "#AEB4BB").box([0.08, 0.07, 0.03], "#AEB4BB", [-0.02, -0.09, 0.6]);
  },
  musician(k) {
    human(k, { top: "#5B2A4E", pants: "#26222B", long: true, hair: "#22150E" }); desk(k);
    k.ball(0.21, "#B36A2C", [-0.06, 1.05, Z + 0.24], [1.15, 1, 0.34]).ball(0.155, "#B36A2C", [0.14, 1.17, Z + 0.24], [1, 1, 0.4]).disc(0.055, 0.02, "#21120A", [0.02, 1.09, Z + 0.32], [Math.PI / 2, 0, 0]).rod([0.2, 1.2, Z + 0.26], [0.78, 1.52, Z + 0.26], 0.028, "#4A2A14").box([0.16, 0.08, 0.03], "#4A2A14", [0.83, 1.55, Z + 0.26], [0, 0, 0.5]);
    k.disc(0.36, 0.5, "#A8322C", [-0.85, 0.72, Z - 0.35]).disc(0.37, 0.03, "#F2E9D4", [-0.85, 0.98, Z - 0.35]).ring(0.37, 0.018, "#C99A4B", [-0.85, 0.97, Z - 0.35], [Math.PI / 2, 0, 0]).rod([-0.3, 0, Z - 0.5], [-0.3, 1.7, Z - 0.5], 0.018, "#8E9299").disc(0.27, 0.014, "#D9A63A", [-0.3, 1.7, Z - 0.5], [0.12, 0, 0.1]);
  },
};
export const TRADES = Object.keys(MAKE);

const NAMES: [RegExp, string][] = [
  [/doctor|nurse|surgeon|dentist|vet\b|health|medic|pharma/i, "doctor"], [/teach|professor|tutor|school|educat|librar/i, "teacher"], [/farm|garden|agri/i, "farmer"],
  [/engineer|builder|construct|architect|mason|labou?r|factory/i, "engineer"], [/chef|cook|bak(er|ing)|barista|kitchen/i, "chef"], [/law|judge|account|bank|manager|business/i, "lawyer"],
  [/program|coder|develop|software|comput|writer|designer|office|reporter/i, "programmer"], [/scien|research|chemi|astronom/i, "scientist"], [/artist|paint|art\b|craftsm|potter/i, "artist"],
  [/tailor|embroid|fashion|sew|barber/i, "tailor"], [/mechanic|driver|repair|weld|plumb|electric|pilot|carpent/i, "mechanic"], [/music|sing|danc|actor/i, "musician"],
];
/** label سے پیشہ؛ پیشہ نہ ہو (Hospital، Phone) تو null */
export const tradeOf = (label: string) => NAMES.find(([re]) => re.test(label))?.[1] ?? null;

const made: Record<string, Worker> = {};
export function worker(trade: string): Worker {
  if (!made[trade]) {
    const k = new Kit();
    MAKE[trade](k);
    made[trade] = k.done();
  }
  return made[trade];
}
