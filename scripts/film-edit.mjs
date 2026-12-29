// Cuts the draft brand film from free Mixkit clips (see docs/film.md). Words, the search and the booking are drawn by the website, so they stay sharp.
// Run from the folder that holds clips/ and node_modules/ffmpeg-static: node film-edit.mjs <output folder>
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
const out = process.argv[2], ff = "node_modules/ffmpeg-static/ffmpeg.exe";
mkdirSync(out, { recursive: true });
const COOL = "colorbalance=rs=-.10:bs=.12:rm=-.06:bm=.08,eq=saturation=.72:brightness=-.03", WARM = "eq=saturation=1.05:brightness=.02";
// clip (or a colour), start, seconds, centre x, centre y, zoom, look
const cuts = [
  ["4870", 1, 2.2, .7, .42, 1.15, WARM], ["4821", .2, 2.6, .64, .42, 1.5, COOL], ["4870", 5, 1.8, .71, .4, 1.5, WARM], ["4821", 2.6, 2, .65, .38, 1.9, COOL],
  ["4865", 2, 1.8, .27, .5, 1.45, WARM], ["#C9ECE8", 0, 4.8], ["52196", 12.2, 3, .66, .44, 1.45, "eq=brightness=.05:saturation=1.1"],
  ["4836", 6, 1.9, .27, .5, 1.45, WARM], ["4821", 7.2, 2.6, .64, .45, 1.2, WARM], ["#172C46", 0, 4.6],
];
const FADE = .3, FPS = 25;
const run = (args) => new Promise((ok, no) => { const p = spawn(ff, ["-y", "-v", "error", ...args], { stdio: "inherit" }); p.on("exit", (c) => (c ? no(new Error(`ffmpeg ${c}`)) : ok())); });
const film = (name, w, crf) => {
  const even = (n) => 2 * Math.round(n / 2), at0 = (c, full, part) => even(Math.min(Math.max(c * full - part / 2, 0), full - part));
  const inputs = cuts.flatMap(([c, ss, t]) => (c[0] === "#" ? ["-f", "lavfi", "-t", String(t), "-i", `color=c=0x${c.slice(1)}:s=${w}x720:r=${FPS}`] : ["-ss", String(ss), "-t", String(t), "-i", `clips/${c}.mp4`]));
  const parts = cuts.map(([c, , , cx, cy, z, look], i) => {
    if (c[0] === "#") return `[${i}:v]setsar=1,format=yuv420p,settb=1/${FPS}[c${i}]`;
    const W = even(1280 * z), H = even(720 * z);
    return `[${i}:v]fps=${FPS},scale=${W}:${H},crop=${w}:720:${at0(cx, W, w)}:${at0(cy, H, 720)},${look},setsar=1,format=yuv420p,settb=1/${FPS}[c${i}]`;
  });
  let last = "c0", at = cuts[0][2];
  const times = [0];
  for (let i = 1; i < cuts.length; i++) { at -= FADE; times.push(+at.toFixed(2)); parts.push(`[${last}][c${i}]xfade=transition=fade:duration=${FADE}:offset=${at.toFixed(2)}[x${i}]`); last = `x${i}`; at += cuts[i][2]; }
  if (w === 1280) console.log("scene starts", times.join(" "), "length", at.toFixed(2));
  return run([...inputs, "-filter_complex", parts.join(";"), "-map", `[${last}]`, "-an", "-c:v", "libx264", "-preset", "medium", "-crf", String(crf), "-movflags", "+faststart", `${out}/${name}.mp4`]);
};
await Promise.all([film("hello-wide", 1280, 25), film("hello-crop", 864, 27)]);
