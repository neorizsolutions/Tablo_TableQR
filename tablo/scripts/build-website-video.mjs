import { openSync } from "fontkit";
import sharp from "sharp";
import ffmpeg from "ffmpeg-static";
import { mkdir, readFile, writeFile, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { spawnSync } from "node:child_process";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const working = path.join(root, "output/website-media/video");
const target = path.join(root, "tablo/public/media/restaurant");
await mkdir(working, { recursive: true });
await mkdir(target, { recursive: true });
const scenes = JSON.parse(
  await readFile(new URL("./website-video-scenes.json", import.meta.url), "utf8"),
);
const typeface = openSync(
  path.join(root, "tablo/public/fonts/plus-jakarta-sans-latin-variable.woff2"),
);
const brandSvg = (
  await readFile(path.join(root, "tablo/public/brand/tablo-lockup-inverse.svg"), "utf8")
)
  .replace(/<svg[^>]*>/, "")
  .replace(/<\/svg>$/, "");
function drawText(text, x, y, size, fill, weight = 500, maxWidth = 490) {
  const font = typeface.getVariation({ wght: weight });
  const run = font.layout(text);
  const advance = run.positions.reduce((sum, position) => sum + position.xAdvance, 0);
  const scale = Math.min(size / font.unitsPerEm, maxWidth / advance);
  let pen = 0;
  const paths = run.glyphs
    .map((glyph, index) => {
      const position = run.positions[index];
      const element = `<path d="${glyph.path.toSVG()}" transform="translate(${pen + position.xOffset},${position.yOffset})"/>`;
      pen += position.xAdvance;
      return element;
    })
    .join("");
  return `<g fill="${fill}" transform="translate(${x} ${y}) scale(${scale} ${-scale})">${paths}</g>`;
}
function run(args) {
  const result = spawnSync(ffmpeg, args, { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
  if (result.error) throw result.error;
  if (result.status) throw new Error(result.stderr);
  return result;
}
function wavDuration(buffer) {
  let rate, length;
  for (let pos = 12; pos + 8 <= buffer.length;) {
    const id = buffer.toString("ascii", pos, pos + 4);
    const size = buffer.readUInt32LE(pos + 4);
    if (id === "fmt ") rate = buffer.readUInt32LE(pos + 16);
    if (id === "data") length = size;
    pos += 8 + size + (size % 2);
  }
  if (!rate || !length) throw new Error("Invalid narration WAV");
  return length / rate;
}
let elapsed = 0;
const captions = [];
const manifest = [];
const timestamp = (seconds) => {
  const ms = Math.round(seconds * 1000);
  return `${String(Math.floor(ms / 3600000)).padStart(2, "0")}:${String(Math.floor(ms / 60000) % 60).padStart(2, "0")}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}.${String(ms % 1000).padStart(3, "0")}`;
};
for (let i = 0; i < scenes.length; i++) {
  const scene = scenes[i];
  const audio = path.join(working, `narration-${i}.wav`);
  const duration = wavDuration(await readFile(audio)) + 1.1;
  const photo = await sharp(path.join(root, `output/website-media/source/${scene.image}.png`))
    .resize(690, 720, { fit: "cover" })
    .png()
    .toBuffer();
  const overlay = Buffer.from(
    `<svg width="1280" height="720" xmlns="http://www.w3.org/2000/svg"><rect width="590" height="720" fill="#173b2b"/><g transform="translate(50 37) scale(.72)">${brandSvg}</g>${drawText(scene.eyebrow, 50, 155, 12, "#c4d5b9", 600)}${scene.title.map((line, n) => drawText(line, 50, 245 + n * 57, 42, "#fffef5", 650)).join("")}${scene.points.map((line, n) => `<circle cx="55" cy="${397 + n * 46}" r="4" fill="#d9ef88"/>${drawText(line, 75, 404 + n * 46, 19, "#e4eedd", 500, 440)}`).join("")}${drawText("ILLUSTRATIVE OVERVIEW | FEATURES VARY BY PLAN", 50, 644, 10, "#bfd0b9", 500)}<rect x="50" y="674" width="490" height="3" rx="1.5" fill="#4d6c52"/><rect x="50" y="674" width="${(490 * (i + 1)) / scenes.length}" height="3" rx="1.5" fill="#d9ef88"/></svg>`,
  );
  const frame = path.join(working, `scene-${i}.png`);
  await sharp({ create: { width: 1280, height: 720, channels: 3, background: "#173b2b" } })
    .composite([
      { input: photo, left: 590, top: 0 },
      { input: overlay, left: 0, top: 0 },
    ])
    .png()
    .toFile(frame);
  const segment = path.join(working, `scene-${i}.mp4`);
  // Gentle camera movement, short fades, padded narration; H.264/AAC with web-compatible pixels.
  run([
    "-y",
    "-loop",
    "1",
    "-i",
    frame,
    "-i",
    audio,
    "-vf",
    `scale=2560:1440,zoompan=z='min(zoom+0.000035,1.018)':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=1:s=1280x720:fps=24,fade=t=in:st=0:d=0.3,fade=t=out:st=${duration - 0.3}:d=0.3,format=yuv420p`,
    "-af",
    "apad",
    "-t",
    String(duration),
    "-c:v",
    "libx264",
    "-preset",
    "medium",
    "-crf",
    "27",
    "-c:a",
    "aac",
    "-b:a",
    "80k",
    "-ar",
    "44100",
    "-ac",
    "1",
    "-movflags",
    "+faststart",
    segment,
  ]);
  const sentences = scene.narration.match(/[^.!?]+[.!?]+/g) || [scene.narration];
  const words = sentences.map((s) => s.trim().split(/\s+/).length);
  const total = words.reduce((a, b) => a + b, 0);
  let offset = 0;
  sentences.forEach((sentence, n) => {
    const start = elapsed + offset;
    offset += (words[n] / total) * (duration - 1.1);
    captions.push(`${timestamp(start)} --> ${timestamp(elapsed + offset)}\n${sentence.trim()}\n`);
  });
  manifest.push({ scene: i, title: scene.title.join(" "), start: elapsed, duration });
  elapsed += duration;
  console.log(`Rendered scene ${i + 1}/${scenes.length} (${duration.toFixed(1)}s)`);
}
const list = path.join(working, "concat.txt");
await writeFile(list, scenes.map((_, i) => `file 'scene-${i}.mp4'`).join("\n"));
const final = path.join(target, "tablo-restaurant-overview-v2.mp4");
run([
  "-y",
  "-f",
  "concat",
  "-safe",
  "0",
  "-i",
  list,
  "-c",
  "copy",
  "-movflags",
  "+faststart",
  final,
]);
await writeFile(
  path.join(target, "tablo-restaurant-overview-en-v2.vtt"),
  `WEBVTT\n\n${captions.join("\n")}`,
);
await writeFile(
  path.join(working, "manifest.json"),
  JSON.stringify({ duration: elapsed, bytes: (await stat(final)).size, scenes: manifest }, null, 2),
);
console.log(
  `Video: ${elapsed.toFixed(1)}s, ${((await stat(final)).size / 1024 / 1024).toFixed(2)} MB`,
);
