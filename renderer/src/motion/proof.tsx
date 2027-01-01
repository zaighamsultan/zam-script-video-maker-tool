/**
 * The proof: a sheet of paper that names a real source, its one line of real words, and a marker that runs over them. It is an own, neutral sheet on purpose:
 * no logo, no copied layout, and everything that is not quoted is only drawn as grey lines. So nobody can take it for the original page, and nothing is claimed
 * that the source did not write. The values come from const PROOF, which the engine has checked on the page.
 *
 * A text that is free for everybody (const PROOF then has its real paragraph and licence) is shown as an article, like on a web page: name of the site, title,
 * a real photo, the whole paragraph with its blue links, and only the one line is marked. Still no logo, and no word is changed.
 */
import { useMemo } from "react";
import * as THREE from "three";
import { canvasTexture } from "./heritage";
import { clamp01, mix, rnd, type V3 } from "./kit";

export type Proof = { quote: string; source: string; title: string; date: string; url: string; checked: string; paragraph?: string; license?: string };
const W = 1200, H = 1500, M = 96, SERIF = "'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, serif";
const SANS = "Arial, Helvetica, sans-serif", TALL = 1870, SIDE = 70, PIC = { y: 372, h: 560 };
type Word = { text: string; x: number; y: number; w: number; link: boolean };
type Line = { text: string; x: number; y: number; w: number };

const words = (t: string) => t.replace(/(\d) (?=(?:m|km|cm|mm|ft|mi|kg|g|°C|°F|%|million|billion|trillion)\b)/g, "$1\u00a0").split(" "); // a number stays with its unit
const pen = () => document.createElement("canvas").getContext("2d")!;
function wrap(text: string, font: string, room: number, g = pen()) {
  g.font = font;
  const out: string[] = [];
  for (const word of words(text)) { const last = out[out.length - 1]; if (last !== undefined && g.measureText(`${last} ${word}`).width <= room) out[out.length - 1] = `${last} ${word}`; else out.push(word); }
  return out.map((t) => ({ text: t, w: g.measureText(t).width }));
}
const bare = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
/** The article: every word of the paragraph at its place, and the lines of the quote in it */
function article(p: Proof, pic: boolean) {
  const g = pen(), top = pic ? PIC.y + PIC.h + 62 : PIC.y + 10, room = W - 2 * SIDE, find = words(p.quote).map(bare).filter(Boolean);
  let open = false;
  const all = words(p.paragraph!).map((raw) => { const link = open || raw.includes("[["); open = raw.lastIndexOf("[[") > raw.lastIndexOf("]]") || (open && !raw.includes("]]")); return { text: raw.replace(/\[\[|\]\]/g, ""), link }; });
  let size = 66, out: Word[] = [];
  for (; size >= 34; size -= 2) {
    g.font = `400 ${size}px ${SANS}`; const space = g.measureText(" ").width; let x = 0, y = top + size;
    out = all.map((a) => { const w = g.measureText(a.text).width; if (x + w > room) { x = 0; y += size * 1.5; } const word = { ...a, x: SIDE + x, y, w }; x += w + space; return word; });
    if (y < TALL - 130) break;
  }
  const at = out.map((a, i) => ({ i, t: bare(a.text) })).filter((a) => a.t), from = at.findIndex((_, i) => find.every((f, j) => at[i + j]?.t === f)), lines: Line[] = [];
  if (from >= 0) for (const a of out.slice(at[from].i, at[from + find.length - 1].i + 1)) { const last = lines[lines.length - 1]; if (last && last.y === a.y) { last.w = a.x + a.w - last.x; last.text += ` ${a.text}`; } else lines.push({ text: a.text, x: a.x, y: a.y, w: a.w }); }
  return { size, lines, all: out, H: TALL };
}
/** Where everything stands; the quote as large as it can be in at most four lines */
function plan(p: Proof, pic = false) {
  if (p.paragraph) { const a = article(p, pic); if (a.lines.length) return { ...a, head: 0, title: [], gap: a.size * 1.5 }; }
  let size = 128, rows = wrap(p.quote, `700 ${size}px ${SERIF}`, W - 2 * M);
  while ((rows.length > 4 || rows.some((r) => r.w > W - 2 * M)) && size > 60) { size -= 6; rows = wrap(p.quote, `700 ${size}px ${SERIF}`, W - 2 * M); }
  let head = 96; while (wrap(p.source, `700 ${head}px ${SERIF}`, 9e9)[0] && wrap(p.source, `700 ${head}px ${SERIF}`, 9e9)[0].w > W - 2 * M && head > 44) head -= 4;
  const title = p.title ? wrap(p.title, `400 52px ${SERIF}`, W - 2 * M).slice(0, 2) : [], top = (p.source ? 400 : 250) + title.length * 66 + 150, gap = size * 1.34;
  return { size, head, title, gap, H, all: null as Word[] | null, lines: rows.map((r, i): Line => ({ ...r, x: M, y: top + (i + 0.8) * gap })) };
}
const long = (d: string) => { const m = d.match(/^(\d{4})-(\d\d)-(\d\d)$/); return m ? `${+m[3]} ${["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][+m[2] - 1]} ${m[1]}` : d; };

function paper(g: CanvasRenderingContext2D, p: Proof, o: ReturnType<typeof plan>) {
  g.fillStyle = "#F3EEE1"; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${rnd(`f${i}`) > 0.5 ? "120,100,70" : "255,255,250"},.07)`; g.fillRect(rnd(`x${i}`, 0, W), rnd(`y${i}`, 0, H), rnd(`w${i}`, 2, 26), rnd(`h${i}`, 1, 3)); }
  g.fillStyle = "#6A6358"; g.font = `600 34px ${SERIF}`; g.textBaseline = "alphabetic"; g.fillText(p.source ? "SOURCE" : "KEY POINT", M, 116); // without a source it is the own line of the channel, and says so
  if (p.date) { g.textAlign = "right"; g.fillText(long(p.date), W - M, 116); g.textAlign = "left"; }
  g.fillStyle = "#26221C"; g.fillRect(M, 142, W - 2 * M, 7);
  if (p.source) { g.font = `700 ${o.head}px ${SERIF}`; g.fillText(p.source, M, 262); g.fillRect(M, 306, W - 2 * M, 2); }
  g.fillStyle = "#4A443A"; g.font = `400 52px ${SERIF}`; o.title.forEach((t, i) => g.fillText(t.text, M, 384 + i * 66));
  const grey = (y: number, n: number, key: string) => { g.fillStyle = "rgba(70,64,54,.17)"; for (let i = 0; i < n; i++) g.fillRect(M, y + i * 40, (W - 2 * M) * (i === n - 1 ? rnd(key, 0.45, 0.7) : rnd(`${key}${i}`, 0.94, 1)), 13); };
  grey((p.source ? 400 : 220) + o.title.length * 66, 2, "a");
  const end = o.lines[o.lines.length - 1].y + o.gap * 0.6; grey(end, Math.max(1, Math.floor((H - 170 - end) / 40)), "b");
  g.fillStyle = "#26221C"; g.fillRect(M, H - 130, W - 2 * M, 2);
  g.fillStyle = "#6A6358"; g.font = `400 34px ${SERIF}`; g.fillText(p.url.replace(/^https?:\/\/(www\.)?/, "").split("/")[0], M, H - 74);
  if (p.source && p.checked) { g.textAlign = "right"; g.fillText(`checked ${long(p.checked)}`, W - M, H - 74); g.textAlign = "left"; }
}

/** The sheet of the article without its paragraph */
function site(g: CanvasRenderingContext2D, p: Proof, pic: boolean, caption: string) {
  g.fillStyle = "#FBFAF6"; g.fillRect(0, 0, W, TALL); g.textBaseline = "alphabetic";
  const put = (t: string, x: number, y: number, font: string, color: string, right = false) => { g.font = font; g.fillStyle = color; g.textAlign = right ? "right" : "left"; g.fillText(t, x, y); g.textAlign = "left"; return g.measureText(t).width; };
  g.fillStyle = "#F0EFEA"; g.fillRect(0, 0, W, 116); g.fillStyle = "#C8CCD1"; g.fillRect(0, 116, W, 3);
  g.strokeStyle = "#54595D"; g.lineWidth = 6; for (const y of [44, 58, 72]) { g.beginPath(); g.moveTo(SIDE, y); g.lineTo(SIDE + 42, y); g.stroke(); }
  const name = put(p.source, SIDE + 76, 74, `400 50px ${SERIF}`, "#202122"), box = SIDE + 76 + name + 50;
  g.fillStyle = "#FFFFFF"; g.fillRect(box, 28, W - SIDE - box, 62); g.strokeStyle = "#A2A9B1"; g.lineWidth = 3; g.strokeRect(box, 28, W - SIDE - box, 62);
  g.strokeStyle = "#72777D"; g.lineWidth = 5; g.beginPath(); g.arc(box + 36, 56, 13, 0, 7); g.moveTo(box + 46, 66); g.lineTo(box + 57, 77); g.stroke(); put("Search", box + 76, 71, `400 32px ${SANS}`, "#72777D");
  let size = 92; while (wrap(p.title, `400 ${size}px ${SERIF}`, 9e9, g)[0].w > W - 2 * SIDE && size > 40) size -= 4;
  put(p.title, SIDE, 238, `400 ${size}px ${SERIF}`, "#101418"); g.fillStyle = "#A2A9B1"; g.fillRect(SIDE, 266, W - 2 * SIDE, 3);
  const tab = put("Article", SIDE, 322, `700 32px ${SANS}`, "#202122"); g.fillStyle = "#202122"; g.fillRect(SIDE, 338, tab, 5); put(p.date ? long(p.date) : `checked ${long(p.checked)}`, W - SIDE, 322, `400 30px ${SANS}`, "#54595D", true);
  if (pic) { g.fillStyle = "#EAECF0"; g.fillRect(SIDE, PIC.y, W - 2 * SIDE, PIC.h); if (caption) put(caption, SIDE, PIC.y + PIC.h + 36, `400 25px ${SANS}`, "#54595D"); }
  g.fillStyle = "#C8CCD1"; g.fillRect(SIDE, TALL - 84, W - 2 * SIDE, 2);
  put(p.url.replace(/^https?:\/\/(www\.)?/, "").split("/")[0], SIDE, TALL - 38, `400 28px ${SANS}`, "#54595D"); put(`Text: ${p.license}`, W - SIDE, TALL - 38, `400 28px ${SANS}`, "#54595D", true);
}

/** k 0..1 over all lines of the quote: which line, and how far in it */
function run(lines: Line[], k: number) {
  let left = clamp01(k) * lines.reduce((s, l) => s + l.w, 0);
  return lines.map((l) => { const d = Math.min(l.w, Math.max(0, left)); left -= l.w; return d / l.w; });
}
/** pic: the article has a photo; say the same to Page, markAt and quoteAt */
type Place = { pos: V3; rot?: V3; w?: number; pic?: boolean };
const turn = ({ pos, rot = [0, 0, 0] }: Place, x: number, y: number, z: number): V3 => { const v = new THREE.Vector3(x, y, z).applyEuler(new THREE.Euler(...rot)); return [pos[0] + v.x, pos[1] + v.y, pos[2] + v.z]; };

/** In the world: where the tip of the marker is at k (put <Marker tip={...}> and the hero's hand there) */
export function markAt(p: Proof, place: Place, k: number): V3 {
  const o = plan(p, place.pic), done = run(o.lines, k), i = Math.max(0, done.findIndex((d) => d < 1) < 0 ? o.lines.length - 1 : done.findIndex((d) => d < 1)), l = o.lines[i], w = place.w ?? 1, u = w / W;
  return turn(place, (l.x + l.w * done[i] - W / 2) * u, (o.H / 2 - l.y + o.size * 0.32) * u, 0.004 * w);
}
/** The middle of the quote in the world: look there */
export function quoteAt(p: Proof, place: Place): V3 {
  const o = plan(p, place.pic), y = (o.lines[0].y + o.lines[o.lines.length - 1].y) / 2 - o.size * 0.35; return turn(place, 0, (o.H / 2 - y) * ((place.w ?? 1) / W), 0);
}

/** The sheet, upright and looking to +z; lay it on a table with rot={[-Math.PI / 2, 0, 0]}. w = its width, 1.25 as high (an article 1.56). k 0..1 = how far the marker has run */
export function Page({ pos, rot = [0, 0, 0], w = 1, k = 0, ink = "#FFE14A", pic = false, photo = null, focus = 0.5, caption = "", ...p }: Proof & Place & { k?: number; ink?: string; photo?: THREE.Texture | null; focus?: number; caption?: string }) {
  const o = useMemo(() => plan(p, pic), [p.quote, p.source, p.title, p.paragraph, pic]), u = w / W, H = o.H, slot = (W - 2 * SIDE) / PIC.h;
  const print = useMemo(() => { if (!photo) return null; const im = photo.image as { width: number; height: number }, a = im.width / im.height, c = photo.clone(); c.repeat.set(Math.min(1, slot / a), Math.min(1, a / slot)); c.offset.set((1 - c.repeat.x) / 2, Math.min(1 - c.repeat.y, Math.max(0, 1 - focus - c.repeat.y / 2))); c.needsUpdate = true; return c; }, [photo, focus]);
  const [sheet, text] = useMemo(() => [canvasTexture(W, H, (g) => o.all ? site(g, p, pic, caption) : paper(g, p, o)), canvasTexture(W, H, (g) => { if (o.all) { g.font = `400 ${o.size}px ${SANS}`; o.all.forEach((a) => { g.fillStyle = a.link ? "#2A55B8" : "#202122"; g.fillText(a.text, a.x, a.y); }); return; } g.fillStyle = "#14110D"; g.font = `700 ${o.size}px ${SERIF}`; o.lines.forEach((l) => g.fillText(l.text, l.x, l.y)); })], [o, p.url, p.date, p.checked, caption]);
  return <group position={pos} rotation={rot}>
    <mesh receiveShadow castShadow><boxGeometry args={[w, w * (H / W), 0.004 * w]} /><meshStandardMaterial color="#E9E2D2" roughness={0.95} /></mesh>
    <mesh position={[0, 0, 0.0026 * w]} receiveShadow><planeGeometry args={[w, w * (H / W)]} /><meshLambertMaterial map={sheet} /></mesh>
    {o.all && print && <mesh position={[0, (H / 2 - PIC.y - PIC.h / 2) * u, 0.0032 * w]} receiveShadow><planeGeometry args={[(W - 2 * SIDE) * u, PIC.h * u]} /><meshLambertMaterial map={print} /></mesh>}
    {run(o.lines, k).map((d, i) => { const l = o.lines[i], len = (l.w + 26) * d; return d > 0 && <mesh key={i} position={[(l.x - 13 + len / 2 - W / 2) * u, (H / 2 - l.y + o.size * 0.32) * u, 0.0036 * w]} rotation={[0, 0, rnd(`m${i}`, -0.006, 0.006)]} renderOrder={2} receiveShadow><planeGeometry args={[len * u, o.size * 1.06 * u]} /><meshLambertMaterial color={ink} transparent opacity={0.88} depthWrite={false} /></mesh>; })}
    <mesh position={[0, 0, 0.0046 * w]} renderOrder={3}><planeGeometry args={[w, w * (H / W)]} /><meshBasicMaterial map={text} transparent depthWrite={false} /></mesh>
  </group>;
}

/** The marker itself: its felt tip at `tip`, leaning to `to` (the hand that holds it, about 0.16 away) */
export function Marker({ tip, to, s = 1, ink = "#FFE14A" }: { tip: V3; to: V3; s?: number; ink?: string }) {
  const d = new THREE.Vector3(to[0] - tip[0], to[1] - tip[1], to[2] - tip[2]).normalize(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
  return <group position={tip} quaternion={q} scale={s}>
    <mesh position={[0, 0.008, 0]} castShadow><cylinderGeometry args={[0.006, 0.003, 0.016, 16]} /><meshStandardMaterial color={ink} roughness={0.8} /></mesh>
    <mesh position={[0, 0.03, 0]} castShadow><cylinderGeometry args={[0.013, 0.007, 0.03, 20]} /><meshStandardMaterial color="#22201E" roughness={0.5} /></mesh>
    <mesh position={[0, 0.115, 0]} castShadow><cylinderGeometry args={[mix(0.013, 0.014, 0.5), 0.013, 0.14, 24]} /><meshStandardMaterial color={ink} roughness={0.35} /></mesh>
    <mesh position={[0, 0.19, 0]} castShadow><cylinderGeometry args={[0.012, 0.0135, 0.012, 20]} /><meshStandardMaterial color="#22201E" roughness={0.5} /></mesh>
  </group>;
}
