#!/usr/bin/env node
// press/render.mjs: the announcement images of Taifoon on NEAR, made from code. It runs each command of press/words.json as
// written, saves its output under press/output/, draws the cards and the terminal shots as SVG (press/src/) and renders each SVG to
// PNG with headless Chrome. Text comes from press/words.json, the network and token from coord-lang/near.json, the
// Taifoon mark from assets/banner.svg and NEAR's mark from press/marks/near.svg (the logo of Taifoon's NEAR partner kit).
// Usage: node press/render.mjs [--no-run]   (--no-run draws from the saved output instead of running the commands again)
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

const HERE = new URL('.', import.meta.url).pathname;
const ROOT = join(HERE, '..');
const W = JSON.parse(readFileSync(join(HERE, 'words.json'), 'utf8'));
/** the words the drawing functions read: W, or W with a variant's own words over it (price_card, partner) */
let V = W;
const RAIL = JSON.parse(readFileSync(join(ROOT, 'coord-lang/near.json'), 'utf8'));
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const FONTS = process.env.TAIFOON_FONTS ?? join(homedir(), 'projects/taifoon-web-light/src/assets/fonts');
const OUT = join(HERE, 'output');
const SRC = join(HERE, 'src');

/** Taifoon's design language: the site's palette (taifoon-web TF) */
const C = { ink: '#E6F0F7', blue: '#3DA5FF', green: '#39FF14', teal: '#00B5B8', bg: '#000000', panel: '#050607', panel2: '#0B0D0E',
  dim: 'rgba(230,240,247,0.55)', faint: 'rgba(230,240,247,0.18)', line: 'rgba(61,165,255,0.28)' };
const SANS = "Inter, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif";
const MONO = "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace";

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fill = (tpl, vars) => tpl.replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m);
const VARS = { network: RAIL.network, symbol: RAIL.token.symbol };

/** each font embedded in the SVG, so the SVG renders the same anywhere; without the font folder the system fallbacks draw */
function fontFaces() {
  const faces = [['Inter', 'Inter-Variable.woff2'], ['JetBrains Mono', 'JetBrainsMono-Variable.woff2']];
  return faces.filter(([, file]) => existsSync(join(FONTS, file)))
    .map(([family, file]) => `@font-face{font-family:'${family}';font-weight:100 900;src:url(data:font/woff2;base64,${readFileSync(join(FONTS, file)).toString('base64')}) format('woff2')}`)
    .join('');
}

/** the Taifoon logo (mark and wordmark) as the package banner draws it */
const TAIFOON = (() => {
  const m = readFileSync(join(ROOT, 'assets/banner.svg'), 'utf8').match(/<svg x="[\d.]+" y="[\d.]+" height="[\d.]+" width="[\d.]+" viewBox="0 0 (\d+) (\d+)">([\s\S]*?)<\/svg>/);
  if (!m) throw new Error('taifoon_logo_not_in_banner');
  return { w: Number(m[1]), h: Number(m[2]), inner: m[3] };
})();
const NEAR = (() => {
  const s = readFileSync(join(HERE, 'marks/near.svg'), 'utf8');
  const box = s.match(/viewBox="(-?[\d.]+) (-?[\d.]+) ([\d.]+) ([\d.]+)"/);
  const inner = s.match(/<svg[^>]*>([\s\S]*)<\/svg>/);
  if (!box || !inner) throw new Error('near_mark_unread');
  return { x: Number(box[1]), y: Number(box[2]), w: Number(box[3]), h: Number(box[4]), inner: inner[1] };
})();
const mark = (m, x, y, h, fillColor) =>
  `<svg x="${x}" y="${y}" height="${h}" width="${(h * m.w / m.h).toFixed(2)}" viewBox="${m.x ?? 0} ${m.y ?? 0} ${m.w} ${m.h}"${fillColor ? ` fill="${fillColor}"` : ''}>${m.inner}</svg>`;
const markWidth = (m, h) => h * m.w / m.h;

/** one command run as written; its output and exit code are saved beside the images */
/** the command as written names the published package; this checkout's own CLI answers in its place until that version is published */
const local = (cmd) => cmd.replaceAll('npx -y @taifoon/near', `node ${join(ROOT, 'bin/cli.mjs')}`);
function run(name, cmd) {
  const file = join(OUT, `${name}.txt`);
  if (process.argv.includes('--no-run')) return readFileSync(file, 'utf8').split('\n').slice(1).filter((l) => !/^EXIT \d+$/.test(l)).join('\n').replace(/\n+$/, '');
  let out; let code = 0;
  try { out = execFileSync('/bin/sh', ['-c', local(cmd)], { encoding: 'utf8', cwd: tmpdir(), stdio: ['ignore', 'pipe', 'pipe'] }); }
  catch (e) { out = `${e.stdout ?? ''}${e.stderr ?? ''}`; code = e.status ?? 1; } // the failed run is kept: its output and exit code go to the file and stop the render below
  writeFileSync(file, `$ ${cmd}\n${out.replace(/\n+$/, '')}\nEXIT ${code}\n`);
  if (code !== 0) throw new Error(`command_failed: ${cmd} (exit ${code}, ${file})`);
  return out.replace(/\n+$/, '');
}

const defs = (w, h) => `<defs><style>${fontFaces()}</style>
<pattern id="grid" width="32" height="32" patternUnits="userSpaceOnUse"><path d="M32 0H0V32" fill="none" stroke="rgba(230,240,247,0.05)" stroke-width="1"/></pattern>
<radialGradient id="glow" cx="78%" cy="38%" r="60%"><stop offset="0" stop-color="${C.blue}" stop-opacity="0.16"/><stop offset="1" stop-color="${C.blue}" stop-opacity="0"/></radialGradient>
</defs><rect width="${w}" height="${h}" fill="${C.bg}"/><rect width="${w}" height="${h}" fill="url(#grid)"/><rect width="${w}" height="${h}" fill="url(#glow)"/>`;

/** a point on a circle, the angle in degrees clockwise from 12 o'clock */
const at = (cx, cy, r, deg) => [cx + r * Math.sin(deg * Math.PI / 180), cy - r * Math.cos(deg * Math.PI / 180)];
const arc = (cx, cy, r, a0, a1) => {
  const [x0, y0] = at(cx, cy, r, a0); const [x1, y1] = at(cx, cy, r, a1);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
};

/** the dial: one price at the centre, the two parts of a payment (the agent that calls, the market that prices) as the two halves of the ring */
function dial(cx, cy, R, s, maxX) {
  const out = [];
  for (let i = 0; i < 180; i++) {
    const long = i % 15 === 0;
    const [x0, y0] = at(cx, cy, R + 22 * s, i * 2); const [x1, y1] = at(cx, cy, R + (long ? 36 : 28) * s, i * 2);
    out.push(`<line x1="${x0.toFixed(1)}" y1="${y0.toFixed(1)}" x2="${x1.toFixed(1)}" y2="${y1.toFixed(1)}" stroke="${long ? 'rgba(230,240,247,0.45)' : C.faint}" stroke-width="${long ? 1.4 : 1}"/>`);
  }
  out.push(`<circle cx="${cx}" cy="${cy}" r="${R + 48 * s}" fill="none" stroke="rgba(230,240,247,0.10)" stroke-dasharray="2 6"/>`);
  const halves = Object.keys(V.ways).map((scheme, i) => ({ scheme, color: i === 0 ? C.blue : C.green, a0: i === 0 ? 192 : 12, a1: i === 0 ? 348 : 168 }));
  for (const h of halves) {
    for (let k = 1; k <= 10; k++) {
      const r = R - 16 * s - k * 8.5 * s;
      out.push(`<path d="${arc(cx, cy, r, h.a0 + k * 1.2, h.a1 - k * 1.2)}" fill="none" stroke="${h.color}" stroke-opacity="${k % 3 === 0 ? 0.55 : 0.16}" stroke-width="${(k % 3 === 0 ? 3 : 5) * s}"/>`);
    }
    out.push(`<path d="${arc(cx, cy, R, h.a0, h.a1)}" fill="none" stroke="${h.color}" stroke-width="${16 * s}"/>`);
  }
  for (const deg of [0, 180]) {
    const [x0, y0] = at(cx, cy, R - 10 * s, deg); const [x1, y1] = at(cx, cy, R + 10 * s, deg);
    out.push(`<line x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}" stroke="${C.green}" stroke-width="${2 * s}"/>`);
  }
  const ri = R * 0.46;
  out.push(`<circle cx="${cx}" cy="${cy}" r="${ri}" fill="${C.bg}" stroke="${C.blue}" stroke-opacity="0.75" stroke-width="${1.5 * s}"/>`);
  const t = Object.fromEntries(Object.entries(V.center).map(([k, v]) => [k, esc(fill(v, VARS))]));
  out.push(`<text x="${cx}" y="${cy - ri * 0.42}" text-anchor="middle" font-family="${MONO}" font-size="${13 * s}" letter-spacing="${2 * s}" fill="${C.dim}">${t.top}</text>`);
  out.push(`<text x="${cx}" y="${cy + ri * 0.16}" text-anchor="middle" font-family="${SANS}" font-weight="300" font-size="${46 * s}" fill="${C.ink}">${t.mid}</text>`);
  out.push(`<text x="${cx}" y="${cy + ri * 0.44}" text-anchor="middle" font-family="${MONO}" font-size="${14 * s}" fill="${C.blue}">${t.bottom}</text>`);
  if (t.foot) out.push(`<text x="${cx}" y="${cy + ri * 0.68}" text-anchor="middle" font-family="${MONO}" font-size="${11 * s}" letter-spacing="${1 * s}" fill="${C.dim}">${t.foot}</text>`);
  for (const h of halves) {
    const w = V.ways[h.scheme];
    if (!w) throw new Error(`no_words_for_scheme: ${h.scheme}`);
    const left = h.a0 > 180;
    const [x0, y] = at(cx, cy, R + 64 * s, left ? 312 : 48);
    const width = Math.max(w.label.length * 11 * s, h.scheme.length * 7.5 * s, w.line.length * 6.8 * s);
    const x = left ? x0 : Math.min(x0, maxX - width);
    const anchor = left ? 'end' : 'start';
    out.push(`<text x="${x.toFixed(1)}" y="${(y - 22 * s).toFixed(1)}" text-anchor="${anchor}" font-family="${MONO}" font-size="${15 * s}" font-weight="600" letter-spacing="${2 * s}" fill="${h.color}">${esc(w.label)}</text>`);
    if (!V.plain) out.push(`<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${anchor}" font-family="${MONO}" font-size="${12.5 * s}" fill="${C.ink}">${esc(w.id ?? h.scheme)}</text>`);
    out.push(`<text x="${x.toFixed(1)}" y="${(y + (V.plain ? 0 : 18) * s).toFixed(1)}" text-anchor="${anchor}" font-family="${SANS}" font-size="${(V.plain ? 14 : 13) * s}" fill="${C.dim}">${esc(w.line)}</text>`);
  }
  return out.join('\n');
}

/** a JSON or arrow line, tinted as the site's terminal panels are */
function tint(line) {
  if (line.startsWith('→')) return `<tspan fill="${C.green}">${esc(line)}</tspan>`;
  if (line.startsWith('# ')) return `<tspan fill="${C.blue}">${esc(line)}</tspan>`;
  const m = line.match(/^(\s*)("[^"]+")(:\s*)(.*)$/);
  if (m) return `<tspan fill="${C.ink}" xml:space="preserve">${esc(m[1])}</tspan><tspan fill="${C.blue}">${esc(m[2])}</tspan><tspan fill="${C.dim}">${esc(m[3])}</tspan><tspan fill="${C.ink}">${esc(m[4])}</tspan>`;
  return `<tspan fill="${C.dim}" xml:space="preserve">${esc(line)}</tspan>`;
}

/** a terminal window: the command after the prompt, then its output, line by line */
function terminal(x, y, w, cmd, lines, fs) {
  const lh = fs * 1.62; const bar = fs * 2.1; const pad = fs * 1.3;
  const h = bar + pad * 2 + lh * (lines.length + 1);
  const out = [`<rect x="${x}" y="${y}" width="${w}" height="${h.toFixed(1)}" rx="6" fill="${C.panel}" stroke="${C.line}"/>`,
    `<rect x="${x}" y="${y}" width="${w}" height="${bar.toFixed(1)}" rx="6" fill="${C.panel2}"/><line x1="${x}" y1="${y + bar}" x2="${x + w}" y2="${y + bar}" stroke="${C.line}"/>`];
  [0, 1, 2].forEach((i) => out.push(`<circle cx="${x + pad + i * fs * 1.1}" cy="${y + bar / 2}" r="${fs * 0.3}" fill="rgba(230,240,247,${0.22 - i * 0.05})"/>`));
  out.push(`<text x="${x + w / 2}" y="${y + bar / 2 + fs * 0.32}" text-anchor="middle" font-family="${MONO}" font-size="${fs * 0.72}" letter-spacing="1" fill="${C.dim}">${esc(fill(W.terminal.title, VARS))}</text>`);
  const ty = y + bar + pad + fs;
  out.push(`<text x="${x + pad}" y="${ty}" font-family="${MONO}" font-size="${fs}" xml:space="preserve"><tspan fill="${C.green}">$ </tspan><tspan fill="${C.ink}">${esc(cmd)}</tspan></text>`);
  lines.forEach((l, i) => out.push(`<text x="${x + pad}" y="${(ty + lh * (i + 1)).toFixed(1)}" font-family="${MONO}" font-size="${fs}" xml:space="preserve">${tint(l)}</text>`));
  return { svg: out.join('\n'), h };
}

/** the brand row: kicker, then the Taifoon logo × NEAR's mark */
function brand(x, y, s) {
  const lh = 54 * s; const tw = markWidth(TAIFOON, lh);
  return [`<text x="${x}" y="${y}" font-family="${MONO}" font-size="${17 * s}" letter-spacing="${2.4 * s}" fill="${C.blue}">${esc(V.kicker)}</text>`,
    mark(TAIFOON, x, y + 26 * s, lh),
    `<text x="${x + tw + 22 * s}" y="${y + 26 * s + lh * 0.66}" font-family="${SANS}" font-weight="300" font-size="${34 * s}" fill="${C.dim}">×</text>`,
    `<line x1="${x + tw + 62 * s}" y1="${y + 22 * s}" x2="${x + tw + 62 * s}" y2="${y + 30 * s + lh}" stroke="${C.faint}"/>`,
    mark(NEAR, x + tw + 84 * s, y + 31 * s, lh * 0.62)].join('\n');
}

const textLines = (x, y, lines, size, lh, attrs) => lines.map((l, i) => `<text x="${x}" y="${y + i * lh}" ${attrs} font-size="${size}">${esc(l)}</text>`).join('\n');

function footer(x, y, w, s) {
  const f = V.footer; const bw = f.box.length * (16 * 0.6 + 1.6) * s + 36 * s;
  return [`<text x="${x}" y="${y}" font-family="${MONO}" font-size="${16 * s}" letter-spacing="${2 * s}" fill="${C.ink}">${esc(f.left)}</text>`,
    `<text x="${x + w / 2}" y="${y}" text-anchor="middle" font-family="${MONO}" font-size="${13 * s}" letter-spacing="${1.6 * s}" fill="${C.dim}">${esc(f.mid)}</text>`,
    `<rect x="${x + w - bw}" y="${y - 24 * s}" width="${bw}" height="${36 * s}" fill="none" stroke="${C.blue}"/>`,
    `<text x="${x + w - bw / 2}" y="${y}" text-anchor="middle" font-family="${MONO}" font-size="${16 * s}" letter-spacing="${1.6 * s}" fill="${C.blue}">${esc(f.box)}</text>`].join('\n');
}

/** the partner card's row: one box per pillar, its label in the rail's colour, one plain line under it */
function pillars(x, y, w, s) {
  const gap = 24 * s; const n = V.pillars.length; const bw = (w - gap * (n - 1)) / n; const bh = 118 * s; const colors = [C.blue, C.green, C.ink];
  return V.pillars.map((p, i) => {
    const px = x + i * (bw + gap);
    return [`<rect x="${px}" y="${y}" width="${bw}" height="${bh}" fill="#070B12" stroke="${C.faint}"/>`,
      `<rect x="${px}" y="${y}" width="${bw}" height="${3 * s}" fill="${colors[i % colors.length]}"/>`,
      `<text x="${px + 24 * s}" y="${y + 44 * s}" font-family="${MONO}" font-size="${15 * s}" font-weight="600" letter-spacing="${2.4 * s}" fill="${colors[i % colors.length]}">${esc(p.label)}</text>`,
      textLines(px + 24 * s, y + 78 * s, p.lines, 17 * s, 24 * s, `font-family="${SANS}" fill="${C.ink}"`)].join('\n');
  }).join('\n');
}

/** one card: brand and headline at the top left, the dial at the right (or below, on the square), the terminal across the bottom */
function card({ w, h, s, pad, dialAt, R, termY, termFs, square }, cmd, lines, words = W) {
  V = words;
  const parts = [brand(pad, pad + 40 * s, s)];
  const ty = pad + 40 * s + 26 * s + 54 * s + 86 * s;
  parts.push(textLines(pad, ty, words.title, 46 * s, 56 * s, `font-family="${SANS}" font-weight="300" fill="${C.ink}"`));
  parts.push(textLines(pad, ty + 56 * s * words.title.length + 6 * s, words.sub, 22 * s, 32 * s, `font-family="${SANS}" fill="${C.dim}"`));
  parts.push(dial(dialAt[0], dialAt[1], R, s * (square ? 0.85 : 1), w - pad / 3));
  parts.push(V.pillars ? pillars(pad, termY, w - pad * 2, s) : terminal(pad, termY, w - pad * 2, cmd, lines, termFs).svg);
  parts.push(footer(pad, h - pad * 0.55, w - pad * 2, s));
  V = W;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Taifoon on NEAR">\n${defs(w, h)}\n${parts.join('\n')}\n</svg>\n`;
}

function shot(cmd, lines) {
  const w = 1600; const pad = 56; const fs = 17;
  const t = terminal(pad, pad, w - pad * 2, cmd, lines, fs);
  const h = Math.ceil(pad * 2 + t.h + 28);
  const cap = `<text x="${w - pad}" y="${h - pad * 0.55}" text-anchor="end" font-family="${MONO}" font-size="13" letter-spacing="1.6" fill="${C.dim}">${esc(W.terminal.caption)}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(cmd)}">\n${defs(w, h)}\n${t.svg}\n${cap}\n</svg>\n`;
}

function png(svgFile, pngFile, w, h) {
  const profile = mkdtempSync(join(tmpdir(), 'press-chrome-'));
  try {
    execFileSync(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', `--user-data-dir=${profile}`,
      `--window-size=${w},${h}`, '--virtual-time-budget=3000', `--screenshot=${pngFile}`, `file://${svgFile}`], { stdio: 'ignore' });
  } finally { rmSync(profile, { recursive: true, force: true }); }
}

mkdirSync(OUT, { recursive: true }); mkdirSync(SRC, { recursive: true });
const out = Object.fromEntries(Object.entries(W.commands).map(([name, cmd]) => [name, run(name, cmd).split('\n')]));
for (const [name, cmd] of Object.entries(W.checks)) console.log(`${name}: ${run(`check-${name}`, cmd).trim()}`);
const layouts = {
  'card-x-1600x900': { w: 1600, h: 900, s: 1, pad: 96, dialAt: [1185, 318], R: 182, termY: 600, termFs: 19 },
  'card-linkedin-1200x627': { w: 1200, h: 627, s: 0.72, pad: 64, dialAt: [905, 212], R: 126, termY: 405, termFs: 14 },
  'card-square-1080x1080': { w: 1080, h: 1080, s: 0.86, pad: 72, dialAt: [540, 612], R: 150, termY: 838, termFs: 13.5, square: true },
};
const images = [];
for (const [name, l] of Object.entries(layouts)) images.push({ name, svg: card(l, W.commands.lines, out.lines), w: l.w, h: l.h });
// the price card: the same layout, its own headline (words.json price_card) and the price command and answer
if (W.partner) for (const [name, l] of Object.entries(layouts)) images.push({ name: name.replace('card-', 'card-partner-'), svg: card(l, '', [], { ...W, ...W.partner, ways: { ...W.ways, ...W.partner.ways } }), w: l.w, h: l.h });
if (W.price_card) for (const [name, l] of Object.entries(layouts)) images.push({ name: name.replace('card-', 'card-price-'), svg: card(l, W.commands.price, out.price, { ...W, ...W.price_card }), w: l.w, h: l.h });
for (const name of Object.keys(W.commands).filter((n) => n !== 'lines' && n !== 'price')) {
  const svg = shot(W.commands[name], out[name]);
  images.push({ name: `terminal-${name}`, svg, w: 1600, h: Number(svg.match(/height="(\d+)"/)[1]) });
}
for (const im of images) {
  const svgFile = join(SRC, `${im.name}.svg`);
  writeFileSync(svgFile, im.svg);
  png(svgFile, join(HERE, `${im.name}.png`), im.w, im.h);
  console.log(`${im.name}.png ${im.w}x${im.h}`);
}
