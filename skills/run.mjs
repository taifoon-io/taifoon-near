#!/usr/bin/env node
// The skills' one step list. skills/<name>/steps.json holds a skill's steps. Its SKILL.md shows them (the Steps section is written
// from it), and CI runs them, so the text cannot drift from what runs.
//   node skills/run.mjs <skill> [--break <step>]   run the skill's steps against the live endpoints; a step that no longer answers fails
//   node skills/run.mjs --list                     the skills with a step list, as JSON (the CI matrix)
//   node skills/run.mjs --render | --check         write each SKILL.md's Steps section from its steps.json, or fail where one differs
// CI holds no key and signs nothing: a step that writes, spends or signs is shown and named, never run (`ci: false` with its reason).
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = join(DIR, '..');
const J = (p) => JSON.parse(readFileSync(p, 'utf8'));
const VARS = J(join(DIR, 'vars.json'));
const BEGIN = '<!-- the steps below are written from steps.json by skills/run.mjs --render; edit steps.json -->';
const GH = Boolean(process.env.GITHUB_ACTIONS);

export const skills = () => readdirSync(DIR, { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(join(DIR, d.name, 'steps.json'))).map((d) => d.name).sort();
const stepsOf = (s) => J(join(DIR, s, 'steps.json'));

/** a value at a dotted path; `[]` takes the first element where the rest of the path has a value */
export function at(v, path) {
  const [head, ...rest] = path.split('.');
  if (v == null) return undefined;
  if (head.endsWith('[]')) { const arr = v[head.slice(0, -2)]; if (!Array.isArray(arr)) return undefined;
    for (const x of arr) { const r = rest.length ? at(x, rest.join('.')) : x; if (r != null) return r; } return undefined; }
  const x = v[head];
  return rest.length ? at(x, rest.join('.')) : x;
}

/** the Steps section a SKILL.md shows, from its steps.json */
export function render(doc) {
  const out = [BEGIN, ''];
  if (doc.pre) out.push(doc.pre, '');
  doc.steps.forEach((s, i) => {
    out.push(`${i + 1}. ${s.says}`);
    if (s.run?.length) out.push('   ```sh', ...s.run.map((r) => `   ${r.sh}${r.note ? `   # ${r.note}` : ''}`), '   ```');
    if (s.after) out.push(`   ${s.after}`);
  });
  const used = Object.keys(VARS).filter((k) => doc.steps.some((s) => (s.run ?? []).some((r) => r.sh.includes(`$${k}`))));
  if (used.length) out.push('', `Fill in: ${used.map((k) => `\`$${k}\` ${VARS[k].says}`).join('; ')}.`);
  return out.join('\n');
}

/** the SKILL.md text with its Steps section replaced by the rendered steps */
export function withSteps(md, doc) {
  const i = md.indexOf('\n## Steps\n'); if (i < 0) throw new Error('SKILL.md has no "## Steps" section');
  const from = i + '\n## Steps\n'.length; const next = md.indexOf('\n## ', from);
  return `${md.slice(0, from)}\n${render(doc)}\n${next < 0 ? '' : md.slice(next)}`;
}

/** what one command's answer must hold; null when it holds, else what is missing */
export function verdict(r, out, code) {
  const e = r.expect ?? {};
  const exits = e.exit ?? [0];
  if (!exits.includes(code)) return `exit ${code}, expected ${exits.join(' or ')}`;
  if (!e.json && !e.ok_has) return null;
  let v; try { v = JSON.parse(out); } catch { return 'the answer is not JSON'; }
  const missing = (e.json ?? []).filter((p) => at(v, p) === undefined);
  if (missing.length) return `the answer lacks ${missing.join(', ')}`;
  const okMissing = v?.ok === true ? (e.ok_has ?? []).filter((p) => at(v, p) === undefined) : [];
  return okMissing.length ? `the answer is ok but lacks ${okMissing.join(', ')}` : null;
}

/** a step names the published command; CI runs this checkout's own CLI in its place, so what ships is what was tested */
const NPX = 'npx -y @taifoon/near';
const local = (cmd) => cmd.replaceAll(NPX, 'node bin/cli.mjs');
const sh = (cmd, env) => spawnSync('bash', ['-o', 'pipefail', '-c', local(cmd)], { cwd: ROOT, env: { ...process.env, ...env }, encoding: 'utf8', timeout: 120_000, maxBuffer: 1 << 26 });
const say = (line) => process.stdout.write(`${line}\n`);

function fill(doc) {
  const env = {};
  for (const k of Object.keys(VARS).filter((k) => doc.steps.some((s) => (s.run ?? []).some((r) => r.sh.includes(`$${k}`))))) {
    const { from, path } = VARS[k].ci;
    const r = sh(from, env); let v;
    try { v = at(JSON.parse(r.stdout), path); } catch { v = undefined; }
    if (v == null) throw new Error(`the value of $${k} (${from} → ${path}) did not answer: ${(r.stderr || r.stdout).slice(0, 300)}`);
    env[k] = String(v); say(`$${k} = ${env[k]}`);
  }
  return env;
}

/** run one skill; a step is broken on purpose with --break <step> (its coord path is sent to a route that does not exist) */
export function run(name, broken = null) {
  const doc = stepsOf(name); const env = fill(doc); const failed = [];
  for (const s of doc.steps) {
    if (!s.run?.length) { say(`- ${s.id}: shown, not a command`); continue; }
    if (s.ci === false) { say(`- ${s.id}: not run in CI: ${s.why}`); continue; }
    for (const r of s.run) {
      const cmd = s.id === broken ? (r.sh.includes('https://coord.taifoon.dev/v1/') ? r.sh.replace('https://coord.taifoon.dev/v1/', 'https://coord.taifoon.dev/v1/broken-on-purpose/') : 'exit 3') : r.sh;
      const p = sh(cmd, env); const why = p.error ? p.error.message : verdict(r, p.stdout, p.status);
      if (why) {
        failed.push(s.id); say(`✗ ${s.id}: ${r.sh}\n    ${why}\n    ${(p.stdout || p.stderr || '').slice(0, 400).replace(/\n/g, '\n    ')}`);
        if (GH) say(`::error title=${name}: step ${s.id} broke::${r.sh} — ${why}`);
      } else say(`✓ ${s.id}: ${r.sh}`);
    }
  }
  return failed;
}

const argv = process.argv.slice(2);
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (argv[0] === '--list') say(JSON.stringify(skills()));
  else if (argv[0] === '--render' || argv[0] === '--check') {
    let drift = 0;
    for (const s of skills()) {
      const p = join(DIR, s, 'SKILL.md'); const now = readFileSync(p, 'utf8'); const want = withSteps(now, stepsOf(s));
      if (now === want) continue;
      if (argv[0] === '--render') { writeFileSync(p, want); say(`wrote ${s}/SKILL.md`); } else { drift = 1; say(`✗ ${s}/SKILL.md differs from its steps.json (node skills/run.mjs --render)`); }
    }
    process.exit(drift);
  } else if (argv[0] && skills().includes(argv[0])) {
    const i = argv.indexOf('--break'); const raw = i >= 0 ? argv[i + 1] || '' : '';
    // --break <skill>:<step> (the CI input) breaks that step of that skill only; --break <step> breaks it in the skill run
    const [bs, bstep] = raw.includes(':') ? raw.split(':') : [argv[0], raw]; const broken = bs === argv[0] && bstep ? bstep : null;
    const failed = run(argv[0], broken);
    if (GH && process.env.GITHUB_STEP_SUMMARY) writeFileSync(process.env.GITHUB_STEP_SUMMARY, `### ${argv[0]}\n\n${failed.length ? `Broke at: ${failed.map((x) => `\`${x}\``).join(', ')}` : 'Every step answered.'}\n`, { flag: 'a' });
    process.exit(failed.length ? 1 : 0);
  } else { process.stderr.write(`skills: ${skills().join(' | ')} | --list | --render | --check\n`); process.exit(2); }
}
