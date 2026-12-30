// "motion" layer: پورے فریم کا 3D concept scene (بی رول کے اوپر، captions اور cards کے نیچے)۔
import { createRef, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AbsoluteFill, Sequence, continueRender, delayRender, getRemotionEnvironment, useCurrentFrame, useVideoConfig } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { loadFont } from "@remotion/fonts";
import type { Edit, MotionKind, Overlay, Style, Timeline } from "../types";
import { Atmosphere, RealSky, ease, type MotionItem, type SceneProps } from "./kit";
import { Credit, Name, plan } from "./footage";
import { AFTER, Early, LeavingBy, Link, hintFor, useJoints, useSceneTime } from "./bridge";
import { Evolution, yearCount } from "./evolution";
import { flight, openingAt, type Run } from "./flight";
import { Full, panelsOf } from "./full";
import { Clip, Drawn, Gallery, Gate, GateState, PreviewVideos, useClips, useImages, type Channel, type ClipProps } from "./heritage";
import { Collapse, Monument, Passing } from "./nature";
import { SunWord } from "./sun";
import { Compare, Compress, Crowd, Door, Generations, History } from "./scenes";
import { Network } from "./network";
import { Paths } from "./paths";
import { People } from "./people";
import { Travel } from "./travel";
import { tradeOf } from "./workers";
import { OWN } from "../own";

/** اصلی clips/تصاویر والے مناظر؛ فائلیں zam/motion_media.py بناتا ہے */
const CLIP_SCENES = { gallery: Gallery, monument: Monument, window: Passing, evolution: Evolution, own: Gallery } satisfies Partial<Record<MotionKind, React.FC<SceneProps & ClipProps>>>;
type ClipKind = keyof typeof CLIP_SCENES;
const hasClips = (k?: MotionKind): k is ClipKind => !!k && k in CLIP_SCENES;

/** "own": a scene written for one sentence of this video (zam/own.py puts it into src/own) */
const Empty: React.FC<SceneProps & ClipProps> = () => <Atmosphere bg="#0A0C12" fogNear={20} fogFar={60} />;

/** compare: دونوں کی اصلی تصویر ہو تو اصلی چیزیں، ورنہ 3D ڈھانچہ */
const isVersus = (o: Overlay) => o.motion === "compare" && !!o.items?.[1]?.src && !!o.items[0].src;

/** network میں انسان ہوں تو وہ اپنے کام میں لگے دکھیں؛ چیزیں ہوں تو سکّے */
const Connected = (p: SceneProps) => (p.items.filter((s) => tradeOf(s.label)).length >= Math.max(2, (p.items.length - 1) / 2) ? <People {...p} /> : <Network {...p} />);

const SCENES: Record<Exclude<MotionKind, ClipKind | "footage" | "tv">, React.FC<SceneProps>> = {
  history: History, compare: Compare, network: Connected, generations: Generations,
  compress: Compress, crowd: Crowd, paths: Paths, door: Door, collapse: Collapse, sun: SunWord, travel: Travel,
};

/** سین سے جڑی motion layer کا شروع (overlays.tsx کے layerStart جیسا؛ وہاں سے لیں تو import دائرہ بن جاتا ہے) */
function startOf(o: Overlay, timeline: Timeline) {
  const s = o.anchorScene != null ? timeline.scenes.find((x) => x.id === o.anchorScene) : undefined;
  return s ? s.from / timeline.fps + (o.offset ?? 0) : o.start;
}

/** پوری ویڈیو کا 3D سفر: مناظر، اور ان کے بیچ کی سب clips؛ ہر منظر پچھلے کی کسی چیز کے اندر سے نکلتا ہے (bridge.tsx) */
export function MotionLayers({ edit, timeline, src, style }: { edit: Edit; timeline: Timeline; src: (f: string) => string; style: Style }) {
  const { overlays } = edit;
  const ready = useFontReady(timeline, src, overlays.some((o) => o.type === "motion" && !o.hidden));
  const { solids, runs } = useMemo(() => flight(overlays, timeline, edit, (o) => startOf(o, timeline), style.seed % 97), [overlays, timeline, edit, style.seed]);
  const joint = useJoints(solids.length + runs.length - 1);
  if (!ready) return null;
  const { fps } = timeline;
  const parts = [
    ...solids.map((s) => ({ key: s.o.id, from: s.from, to: s.to, opens: openingAt(s.to, s.o, overlays, timeline), node: isVersus(s.o)
      ? <Real o={s.o} dur={s.o.duration} start={s.from} cards={overlays} timeline={timeline} src={src} style={style} />
      : hasClips(s.o.motion) ? <PictureMotion o={s.o} kind={s.o.motion} font={timeline.font.family} src={src} /> : <Motion o={s.o} font={timeline.font.family} src={src} /> })),
    ...runs.map((r) => ({ key: `run${r.from.toFixed(2)}`, from: r.from, to: r.to, opens: openingAt(r.to, null, overlays, timeline), node: <Real run={r} dur={r.to - r.from} start={r.from} cards={overlays} timeline={timeline} src={src} style={style} /> })),
  ].sort((a, b) => a.from - b.from);
  return (
    <>
      {parts.map((p, i) => {
        const [prev, next] = [parts[i - 1], parts[i + 1]];
        // پورے frames میں، تاکہ دونوں پرتیں ایک ہی لمحہ دکھائیں
        const lead = (q?: typeof p) => (q ? Math.round(hintFor(q.to - q.from) * fps) / fps : 0);
        const [hintIn, hintOut] = [lead(prev), next ? lead(p) : 0];
        const from = Math.round(p.from * fps) - Math.round(hintIn * fps);
        const end = Math.round((p.to + (next ? AFTER : 0.2)) * fps);
        const dur = (Math.round(p.to * fps) - Math.round(p.from * fps)) / fps;
        return (
          <Sequence key={p.key} from={from} durationInFrames={Math.max(1, end - from)}>
            <Link before={joint(i - 1)} after={next ? joint(i) : null} dur={dur} hintIn={hintIn} hintOut={hintOut} kindIn={prev?.opens ?? "burn"} kindOut={p.opens} seed={style.seed % 50 + i}>{p.node}</Link>
          </Sequence>
        );
      })}
    </>
  );
}

/** اصلی clips اور تصویریں 3D دنیا میں؛ نام اور سند ان کے اوپر، صاف لکھائی میں۔ run: مسلسل سفر، o: compare */
function Real({ o, run, dur, start, cards, timeline, src, style }: { o?: Overlay; run?: Run; dur: number; start: number; cards: Overlay[]; timeline: Timeline; src: (f: string) => string; style: Style }) {
  const { width, height, fps } = useVideoConfig();
  const t = useSceneTime();
  const early = useContext(Early);
  const [seed, tall, u] = [style.seed % 97, height > width, Math.min(width, height)] as const;
  const { shots, panels, which, stops } = useMemo(() => {
    const shots = run?.shots ?? plan(o?.items ?? [], dur, seed);
    return { shots, stops: run?.stops ?? [], ...panelsOf(shots) };
  }, [o, run, dur, seed]);
  const pictures = useImages(panels.map((p) => (p.video ? null : src(p.src))));
  const channels: Channel[] = panels.map((p) => {
    const from = Math.max(0, p.from - 1);
    return { src: src(p.src), video: p.video, from, to: o ? dur : p.to + 1, skip: p.trim + Math.max(0, from - p.zero) * p.speed, speed: p.speed };
  });
  const refs = useMemo(() => Array.from({ length: panels.length }, () => createRef<HTMLVideoElement>()), [panels.length]);
  const versus = useMemo(() => (o?.items ? { items: o.items as MotionItem[], font: timeline.font.family } : undefined), [o, timeline.font.family]);
  if (!pictures) return null;
  const shot = shots[Math.max(0, shots.findLastIndex((s) => t >= s.from - 0.1))];
  const nth = Math.max(0, stops.findLastIndex((s) => t >= s.at));
  const stop = stops[nth];
  const at = start + (stop?.at ?? 0);
  const busy = cards.some((c) => c.type === "card" && !c.hidden && startOf(c, timeline) < at + 2.4 && startOf(c, timeline) + c.duration > at);
  // نام اپنی ہی تصویر پر رہے: کیمرہ اگلی کی طرف چلے تو ہٹ جائے
  const until = stop ? Math.min(stop.end, stop.at + 3.6, shots.find((s) => s.from > stop.at + 0.4)?.from ?? 99, o ? 99 : Math.max(stop.at + 1, dur - 0.5)) : 0; // کیمرہ نکلنے لگے تو نام captions پر نہ پھسلے
  const show = !stop || busy ? 0 : ease(t, stop.at - 0.05, stop.at + 0.28) * (1 - ease(t, until - 0.45, until - 0.15));
  return (
    <Stage width={width} height={height}
      scene={<Full t={t} dur={dur} tall={tall} seed={seed} shots={shots} panels={panels} which={which} versus={versus} pictures={pictures} channels={channels} videoRefs={refs} />}>
      <PreviewVideos channels={channels} refs={refs} fps={fps} early={early} />
      <AbsoluteFill style={{ background: "linear-gradient(0deg, rgba(8,5,2,.6) 0%, rgba(8,5,2,.18) 24%, transparent 38%)" }} />
      <div style={{ position: "absolute", left: "6%", right: "6%", bottom: tall ? "22%" : "16.5%", display: "flex", justifyContent: tall ? "center" : nth % 2 ? "flex-end" : "flex-start" }}>
        <Name text={stop?.label ?? ""} u={u} k={show} accent={style.accent} align={tall ? "center" : nth % 2 ? "right" : "left"} />
      </div>
      <Credit text={shot?.pic?.credit} u={u} />
    </Stage>
  );
}

/** 3D text ایک بار canvas پر لکھا جاتا ہے، اس لیے فونٹ پہلے تیار ہونا چاہیے */
function useFontReady(timeline: Timeline, src: (f: string) => string, needed: boolean) {
  const { family, file } = timeline.font;
  const wait = needed && !!file;
  const [ready, setReady] = useState(!wait);
  const [handle] = useState(() => (wait ? delayRender("Loading font for 3D text") : null));
  useEffect(() => {
    if (!wait || !file) return;
    loadFont({ family, url: src(file) })
      .catch((e) => console.error("3D font load failed", e))
      .finally(() => setReady(true));
  }, [wait, file, family, src]);
  // منظر لگ جانے کے بعد ہی چھوڑیں، ورنہ پہلا frame خالی کھنچ سکتا ہے
  useEffect(() => { if (ready && handle !== null) continueRender(handle); }, [ready, handle]);
  return ready || !wait;
}

function Motion({ o, font, src }: { o: Overlay; font: string; src: (f: string) => string }) {
  const { width, height } = useVideoConfig();
  const Scene = SCENES[(o.motion ?? "history") as keyof typeof SCENES];
  const t = useSceneTime();
  const items: MotionItem[] = o.items?.length ? o.items : [{ label: o.text, at: 0.5 }];
  const props: SceneProps = { t, dur: o.duration, text: o.text, items, font, tall: height > width };
  return (
    <Stage width={width} height={height} sky={o.sky ? src(o.sky.src) : undefined} secs={o.duration} scene={<Scene {...props} />}>
      <Hud o={o} t={t} items={items} font={font} />
    </Stage>
  );
}

/** اصلی آسمان کا frame منظر تک پہنچائے (kit.tsx کا Sky اسے گنبد پر پھیلاتا ہے) */
function SkyFeed({ channel, t, refs, children }: { channel: Channel; t: number; refs: ClipProps["videoRefs"]; children: React.ReactNode }) {
  const clips = useClips([channel], [Math.max(0, t)]);
  return <Clip i={0} clips={clips} refs={refs}>{(tex) => <RealSky.Provider value={tex}>{children}</RealSky.Provider>}</Clip>;
}

function Stage({ width, height, scene, children, sky, secs = 0 }: { sky?: string; secs?: number; width: number; height: number; scene: React.ReactNode; children?: React.ReactNode }) {
  const frame = useCurrentFrame();
  const held = useRef<{ frame: number; free: () => void } | null>(null);
  const drawn = useRef(-1);
  const [gate] = useState(() => new GateState());
  const joint = useContext(LeavingBy);
  const early = useContext(Early);
  const t = useSceneTime();
  const { fps } = useVideoConfig();
  const skyRef = useRef<HTMLVideoElement>(null);
  const skyRefs = useMemo(() => [skyRef], []);
  const above = useMemo((): Channel | null => (sky ? { src: sky, video: true, from: 0, to: Math.max(0.5, secs) } : null), [sky, secs]);
  // render: یہ frame تب تک رکا رہے جب تک اس کا 3D منظر سب clips سمیت بن نہ جائے
  useLayoutEffect(() => {
    if (!getRemotionEnvironment().isRendering || drawn.current === frame) return;
    const handle = delayRender(`Drawing 3D frame ${frame}`, { timeoutInMilliseconds: 170000 });
    let open = true;
    const free = () => {
      if (open) continueRender(handle);
      open = false;
    };
    held.current = { frame, free };
    return free;
  }, [frame]);
  const onDrawn = useCallback((f: number) => {
    drawn.current = f;
    if (held.current?.frame === f) held.current.free();
  }, []);
  return (
    <AbsoluteFill style={{ backgroundColor: "#06080E" }}>
      <ThreeCanvas width={width} height={height} shadows="percentage" gl={{ antialias: false, powerPreference: "high-performance" }}>
        <Gate.Provider value={gate}>
          <LeavingBy.Provider value={joint}>{above ? <SkyFeed channel={above} t={t} refs={skyRefs}>{scene}</SkyFeed> : scene}</LeavingBy.Provider>
          {getRemotionEnvironment().isRendering && <Drawn frame={frame} onDrawn={onDrawn} />}
        </Gate.Provider>
      </ThreeCanvas>
      {above && <PreviewVideos channels={[above]} refs={skyRefs} fps={fps} early={early} />}
      {children}
    </AbsoluteFill>
  );
}

function PictureMotion({ o, kind, font, src }: { o: Overlay; kind: ClipKind; font: string; src: (f: string) => string }) {
  const { width, height, fps } = useVideoConfig();
  const t = useSceneTime();
  const early = useContext(Early);
  const items: MotionItem[] = o.items?.length ? o.items : [{ label: o.text, at: 0.3 }];
  const pictures = useImages(items.map((i) => (i.src && i.mediaKind !== "video" ? src(i.src) : null)));
  const channels: Channel[] = items.map((s) => ({
    src: s.src ? src(s.src) : null, video: s.mediaKind === "video",
    from: 0, to: o.duration,
  }));
  const refs = useMemo(() => Array.from({ length: items.length }, () => createRef<HTMLVideoElement>()), [items.length]);
  if (!pictures) return null;
  const props = { t, dur: o.duration, text: o.text, items, font, tall: height > width, pictures, channels, videoRefs: refs };
  const Scene = kind === "own" ? OWN[o.own ?? ""] ?? Empty : CLIP_SCENES[kind];
  return (
    <Stage width={width} height={height} sky={o.sky ? src(o.sky.src) : undefined} secs={o.duration} scene={<Scene {...props} />}>
      {kind === "evolution" && <Hud o={o} t={t} items={items} font={font} />}
      <PreviewVideos channels={channels} refs={refs} fps={fps} early={early} />
    </Stage>
  );
}

const DIGITS = /[\d.]+/;

/** اسکرین پر گنتی: compress (100 → 10) اور crowd (ختم / نئی) */
function Hud({ o, t, items, font }: { o: Overlay; t: number; items: MotionItem[]; font: string }) {
  const { width, height } = useVideoConfig();
  const unit = Math.min(width, height);
  const urdu = (s: string) => /[\u0600-\u06FF]/.test(s);
  const family = (s: string) => (urdu(s) ? `'${font}', serif` : "'Palatino Linotype', Georgia, serif");
  if (o.motion === "evolution") {
    const n = yearCount(o.text, items, t);
    return n && (
      <div style={{ position: "absolute", top: height * (height > width ? 0.085 : 0.045), width: "100%", textAlign: "center", color: "#FFF3D6", fontFamily: "'Palatino Linotype', Georgia, serif", textShadow: "0 3px 10px rgba(0,0,0,.75), 0 8px 40px rgba(0,0,0,.6)" }}>
        <span style={{ fontWeight: 700, fontSize: unit * 0.125, lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>{n.big}</span>
        {n.small && <span style={{ fontSize: unit * 0.05, marginLeft: unit * 0.018 }}>{n.small}</span>}
      </div>
    );
  }
  if (o.motion === "compress") {
    const [a, b] = [items[0], items[1] ?? items[0]];
    const from = Number(a.label.match(DIGITS)?.[0] ?? 100);
    const to = Number(b.label.match(DIGITS)?.[0] ?? 10);
    const k = ease(t, b.at - 0.3, b.at + 0.65);
    const n = t < b.at - 0.3 ? Math.round(from * ease(t, 0, Math.max(0.4, a.at + 0.35))) : Math.round(from + (to - from) * k);
    return (
      <div style={{ position: "absolute", top: height * 0.07, width: "100%", textAlign: "center", color: k > 0.5 ? "#FFB547" : "#DDEBFA",
        textShadow: "0 6px 40px rgba(0,0,0,.7)" }}>
        <div style={{ fontFamily: "'Arial Black', 'Segoe UI', sans-serif", fontWeight: 700, fontSize: unit * 0.19 * (1 + 0.12 * Math.sin(k * Math.PI)), lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>{n}</div>
        <div dir="auto" style={{ fontFamily: family(o.text), fontSize: unit * 0.045, lineHeight: 1.9, opacity: 0.9 }}>{o.text}</div>
      </div>
    );
  }
  if (o.motion === "crowd") {
    const colors = ["#FF6472", "#FFB547"];
    return (
      <>
        <div style={{ position: "absolute", top: height * 0.07, left: "6%", right: "6%", display: "flex", flexDirection: "row-reverse",
          justifyContent: "space-between", gap: unit * 0.04 }}>
          {items.slice(0, 2).map((s, i) => {
            const k = ease(t, s.at - 0.1, s.at + 0.35);
            const n = Number(s.label.match(DIGITS)?.[0] ?? 0);
            const dec = s.label.includes(".") ? 1 : 0;
            const shown = (n * ease(t, s.at - 0.1, s.at + 1.1)).toFixed(dec);
            return (
              <div key={i} dir={urdu(s.label) ? "rtl" : "ltr"} style={{ opacity: k, transform: `translateY(${(1 - k) * unit * 0.04}px)`, color: colors[i],
                fontFamily: family(s.label), fontWeight: 700, fontSize: unit * 0.07, lineHeight: urdu(s.label) ? 1.9 : 1.2, textShadow: "0 4px 26px rgba(0,0,0,.85)" }}>
                {s.label.replace(DIGITS, shown)}
              </div>
            );
          })}
        </div>
        <div dir="auto" style={{ position: "absolute", bottom: height * 0.03, right: "4%", color: "rgba(255,255,255,.72)", fontFamily: family(o.text),
          fontSize: unit * 0.024, lineHeight: 1.9 }}>{o.text}</div>
      </>
    );
  }
  if (o.motion === "door" && items[0]?.label !== o.text) {
    const k = ease(t, items[0].at - 0.2, items[0].at + 0.35);
    return (
      <div dir="auto" style={{ position: "absolute", top: height > width ? "46%" : "24%", width: "100%", textAlign: "center", opacity: k, transform: `scale(${1.15 - 0.15 * k})`,
        color: "#fff", fontFamily: family(items[0].label), fontWeight: 700, fontSize: unit * 0.1, lineHeight: 1.9, textShadow: "0 3px 10px rgba(0,0,0,.8), 0 6px 40px rgba(0,0,0,.9)" }}>
        {items[0].label}
      </div>
    );
  }
  return null;
}
