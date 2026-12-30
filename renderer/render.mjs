// Draws the pieces of one video: node render.mjs job.json      node render.mjs --browser (only fetch the drawing browser)
// job: { publicDir, props, concurrency, items: [{ out, from, to, props, alpha }] }   one browser and one bundle for all pieces
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import { ensureBrowser, openBrowser, renderMedia, renderStill, selectComposition } from "@remotion/renderer";

const here = path.dirname(fileURLToPath(import.meta.url));
await ensureBrowser();
if (process.argv[2] === "--browser") process.exit(0);

const job = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "zam-video-"));
const chromiumOptions = { gl: "angle" };  // the 3D scenes are drawn by the graphics card
let browser;
try {
  const serveUrl = await bundle({ entryPoint: path.join(here, "src", "index.ts"), publicDir: job.publicDir, outDir });
  browser = await openBrowser("chrome", { chromiumOptions });
  for (const s of job.stills ?? []) {
    const composition = await selectComposition({ serveUrl, id: "ZamVideo", inputProps: job.props, puppeteerInstance: browser, chromiumOptions, timeoutInMilliseconds: 180_000 });
    await renderStill({ serveUrl, composition, inputProps: job.props, output: s.out, frame: s.frame, imageFormat: "jpeg", jpegQuality: 88, scale: 0.5,
      puppeteerInstance: browser, chromiumOptions, timeoutInMilliseconds: 180_000, logLevel: "error" });
  }
  for (const [n, item] of job.items.entries()) {
    const inputProps = { ...job.props, ...item.props };
    const composition = await selectComposition({ serveUrl, id: "ZamVideo", inputProps, puppeteerInstance: browser, chromiumOptions, timeoutInMilliseconds: 180_000 });
    const tmp = item.out.replace(/(\.\w+)$/, ".part$1");
    let last = -1;
    await renderMedia({
      serveUrl, composition, inputProps, outputLocation: tmp, puppeteerInstance: browser, chromiumOptions, muted: true, overwrite: true,
      frameRange: [item.from, item.to], concurrency: job.concurrency, timeoutInMilliseconds: 180_000, logLevel: "error",
      ...(item.alpha
        ? { codec: "prores", proResProfile: "4444", imageFormat: "png", pixelFormat: "yuva444p10le" }
        : { codec: "h264", crf: 16, jpegQuality: 95, imageFormat: "jpeg" }),
      onProgress: ({ progress }) => {
        const p = Math.floor(progress * 4) * 25;
        if (p > last) console.log(`${n + 1}/${job.items.length} ${path.basename(item.out)} ${last = p}%`);
      },
    });
    fs.renameSync(tmp, item.out);
    fs.writeFileSync(item.note, item.key);  // finished: not drawn again until something in it changes
  }
} finally {
  await browser?.close({ silent: true });
  fs.rmSync(outDir, { recursive: true, force: true });
}
process.exit(0);
