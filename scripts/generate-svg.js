import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { flattenDays, todayInEst, calcStreaks } from './stats.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');

// One file per year, oldest first. The last one is the current year.
const years = readdirSync(join(ROOT, 'data'))
  .filter((f) => /^contributions-\d{4}\.json$/.test(f))
  .sort()
  .map((f) => JSON.parse(readFileSync(join(ROOT, 'data', f), 'utf8')));
const current = years.at(-1);
const YEAR = current.meta.year;
const FIRST_YEAR = years[0].meta.year;

const grandTotal = years.reduce((s, y) => s + y.profile.totalContributions, 0);
const allMonths = years.flatMap((y) => y.months.map((m) => ({ ...m, year: y.meta.year })));
const allDays = flattenDays(allMonths);
const streak = calcStreaks(allDays);

const ASSETS = join(ROOT, 'assets');
mkdirSync(ASSETS, { recursive: true });

// ─── Lettering ───
// Text is drawn as outlines from glyphs.json, so it looks the same on every device.
// Glyph units: capital letters are 1000 tall. `size` is the matching font size in px.
const FONT = JSON.parse(readFileSync(join(__dirname, 'glyphs.json'), 'utf8'));
const CAP = 0.727;

function text(x, y, value, size, cls, { anchor = 'start', weight = 'bold', spacing = 0 } = {}) {
  const { glyphs, kern, space } = FONT[weight];
  const k = (size * CAP) / 1000, gap = spacing / k;
  let at = 0, out = '';
  [...String(value)].forEach((ch, i, all) => {
    if (i) at += gap + (kern[all[i - 1] + ch] ?? 0);
    if (ch === ' ') { at += space; return; }
    out += `<path transform="translate(${Math.round(at)})" d="${glyphs[ch][1]}"/>`;
    at += glyphs[ch][0];
  });
  const width = at * k, left = x - (anchor === 'end' ? width : anchor === 'middle' ? width / 2 : 0);
  return { width, svg: `<g class="${cls}" transform="translate(${left.toFixed(2)} ${y}) scale(${k.toFixed(5)})">${out}</g>` };
}

function escapeXml(s) {
  return String(s).replace(/[<>&"']/g, (ch) =>
    ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[ch])
  );
}

const TODAY = todayInEst();
const isCurrentMonth = (year, month) =>
  TODAY.startsWith(`${year}-${String(month).padStart(2, '0')}`);

// The current and previous year stay open on the page. Older years are folded.
const OPEN_YEARS = years.filter((y) => y.meta.year >= YEAR - 1);
const FOLDED_YEARS = years.filter((y) => y.meta.year < YEAR - 1);

// Months of one year, newest first, up to the current month.
const monthRows = (y) => y.months
  .filter((m) => `${y.meta.year}-${String(m.month).padStart(2, '0')}` <= TODAY.slice(0, 7))
  .map((m) => ({ ...m, year: y.meta.year }))
  .reverse();

// Hologram look: translucent glass with light edges over a faint grid and scan lines.
const HOLO = ['#12806a', '#14a583', '#13cb9b', '#16f0b4'];      // levels 1-4
const HOLO_FILL = [0.42, 0.62, 0.85, 1];
const HOLO_TINT = ['#39c0e0', '#2f9fd0', '#4f7fe0', '#8a78e8'];  // empty boxes, by quarter

// Weeks of a month are days 1-7, 8-14, 15-21, 22-28 and 29+.
const weekOf = (date) => Math.floor((Number(date.slice(8)) - 1) / 7);
const sum = (days) => days.reduce((s, d) => s + d.count, 0);

// Contributions in one week -> brightness level.
const getLevel = (c) => c === 0 ? 0 : c <= 5 ? 1 : c <= 15 ? 2 : c <= 30 ? 3 : 4;

// Background shared by every panel. The beam sweeps down slowly unless reduced motion is on.
const holoFrame = (WIDTH, HEIGHT) => `<defs>
<linearGradient id="bg" x2="0" y2="1"><stop stop-color="#08222c"/><stop offset=".5" stop-color="#05141a"/><stop offset="1" stop-color="#061c25"/></linearGradient>
<linearGradient id="beam" x2="0" y2="1"><stop stop-color="#a9f0ff" stop-opacity="0"/><stop offset=".85" stop-color="#a9f0ff" stop-opacity=".10"/><stop offset="1" stop-color="#a9f0ff" stop-opacity=".28"/></linearGradient>
<pattern id="grid" width="29" height="29" patternUnits="userSpaceOnUse"><path d="M29 0H0V29" fill="none" stroke="#a9f0ff" stroke-opacity=".075"/></pattern>
<pattern id="scan" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="1.4" fill="#02090c" fill-opacity=".30"/></pattern>
<filter id="glow" x="-40%" y="-90%" width="180%" height="280%"><feGaussianBlur stdDeviation="5"/></filter>
<filter id="soft" x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
</defs>
<style>
.beam{animation:sweep 9s linear infinite}
@keyframes sweep{from{transform:translateY(-120px)}to{transform:translateY(${HEIGHT}px)}}
@media (prefers-reduced-motion:reduce){.beam{display:none}}
</style>
<rect width="${WIDTH}" height="${HEIGHT}" fill="url(#bg)"/><rect width="${WIDTH}" height="${HEIGHT}" fill="url(#grid)"/>
<rect class="beam" y="0" width="${WIDTH}" height="120" fill="url(#beam)"/>
<rect width="${WIDTH}" height="2" fill="#a9f0ff" filter="url(#soft)"/>`;

// ─────────────────────────── 0. STATUS PANEL ───────────────────────────
// The all-time total inside a ring of the last 52 weeks, wired to a list of "now / personal best".
function generateStatus() {
  const WIDTH = 600, HEIGHT = 400, PAD = 24, CX = 146, CY = 208, LIST_X = 322, LIST_W = WIDTH - PAD - LIST_X;
  const past = allDays.filter((d) => d.date <= TODAY);
  const ring = Array.from({ length: 52 }, (_, i) => sum(past.slice(Math.max(0, past.length - (52 - i) * 7), past.length - (51 - i) * 7)));

  const month = allMonths.find((m) => isCurrentMonth(m.year, m.month));
  const monthWeeks = allMonths.flatMap((m) => [0, 1, 2, 3, 4].map((w) => sum(m.days.filter((d) => weekOf(d.date) === w))));
  const thisWeek = sum((month?.days ?? []).filter((d) => weekOf(d.date) === weekOf(TODAY)));
  const step = grandTotal < 1000 ? 100 : 500;
  const rows = [
    ['week', thisWeek, Math.max(...monthWeeks)],
    ['month', month?.totalContributions ?? 0, Math.max(...allMonths.map((m) => m.totalContributions))],
    ['year', current.profile.totalContributions, Math.max(...years.map((y) => y.profile.totalContributions))],
    ['streak', streak.current, streak.longest],
    ['goal', grandTotal, (Math.floor(grandTotal / step) + 1) * step],
  ];

  const p = [];
  p.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">`);
  p.push(holoFrame(WIDTH, HEIGHT));
  p.push(`<defs><linearGradient id="cone" x2="0" y1="1" y2="0"><stop stop-color="#a9f0ff" stop-opacity=".32"/><stop offset="1" stop-color="#a9f0ff" stop-opacity="0"/></linearGradient></defs>
<style>
.title{fill:#e9fcff}
.name{fill:#e9fcff}
.now{fill:#a9f0ff}.best{fill:#8fb4be}
.on{fill:#03130d}
.total{fill:#e9fcff}
.wire{fill:none;stroke:#a9f0ff;stroke-opacity:.5}.wire-on{fill:none;stroke:${HOLO[3]};stroke-width:1.6}
.spin{animation:spin 60s linear infinite;transform-origin:${CX}px ${CY}px}
@keyframes spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.spin{animation:none}}
</style>`);

  p.push(text(PAD, 48, 'CONTRIBUTIONS', 26, 'title', { spacing: 1.5 }).svg);

  // ring: one spoke per week, clockwise, this week at the top
  p.push(`<path d="M${CX - 18} 372L${CX - 108} ${CY + 40}H${CX + 108}L${CX + 18} 372Z" fill="url(#cone)"/><ellipse cx="${CX}" cy="372" rx="62" ry="8" fill="none" stroke="#a9f0ff" stroke-opacity=".6"/><ellipse cx="${CX}" cy="372" rx="22" ry="3.5" fill="#a9f0ff" filter="url(#soft)"/>`);
  p.push(`<circle cx="${CX}" cy="${CY}" r="119" fill="none" stroke="#a9f0ff" stroke-opacity=".5" stroke-dasharray="2 9" class="spin"/><circle cx="${CX}" cy="${CY}" r="58" fill="#05141a" fill-opacity=".7" stroke="#a9f0ff" stroke-opacity=".5"/>`);
  ring.forEach((n, i) => {
    const lv = getLevel(n), len = [8, 17, 27, 38, 48][lv];
    const at = `x="${CX - 3}" y="${CY - 63 - len}" width="6" height="${len}" transform="rotate(${((i + 1) * 360) / 52} ${CX} ${CY})"`;
    if (lv > 2) p.push(`<rect ${at} fill="${HOLO[lv - 1]}" opacity=".7" filter="url(#soft)"/>`);
    p.push(lv ? `<rect ${at} fill="${HOLO[lv - 1]}" fill-opacity="${Math.max(0.7, HOLO_FILL[lv - 1])}"/>` : `<rect ${at} fill="#2f9fd0" fill-opacity=".4"/>`);
  });
  const total = grandTotal.toLocaleString();
  const size = Math.min(38, (38 * 96) / text(0, 0, total, 38, '').width); // stay inside the ring
  p.push(text(CX, CY + size * 0.36, total, size, 'total', { anchor: 'middle' }).svg);

  rows.forEach(([name, now, best], i) => {
    const on = i === rows.length - 1, y = 72 + i * 62, mid = y + 23, angle = (-46 + i * 23) * Math.PI / 180;
    const x0 = CX + 119 * Math.cos(angle), y0 = CY + 119 * Math.sin(angle);
    p.push(`<path d="M${x0.toFixed(1)} ${y0.toFixed(1)}L${LIST_X - 32} ${mid}H${LIST_X - 12}" class="${on ? 'wire-on' : 'wire'}"/><circle cx="${x0.toFixed(1)}" cy="${y0.toFixed(1)}" r="3" fill="${on ? HOLO[3] : '#a9f0ff'}"/>`);
    if (on) p.push(`<rect x="${LIST_X - 12}" y="${y - 6}" width="${LIST_W + 12}" height="58" fill="${HOLO[3]}" opacity=".5" filter="url(#glow)"/><rect x="${LIST_X - 12}" y="${y - 6}" width="${LIST_W + 12}" height="58" fill="${HOLO[3]}"/>`);
    p.push(text(LIST_X, y + 18, name.toUpperCase(), 17, on ? 'on' : 'name', { spacing: 0.8 }).svg);
    const right = WIDTH - PAD - (on ? 10 : 0);
    const bestText = text(right, y + 18, `/ ${best.toLocaleString()}`, 15, on ? 'on' : 'best', { anchor: 'end', weight: 'medium' });
    p.push(bestText.svg, text(right - bestText.width - 6, y + 18, now.toLocaleString(), 17, on ? 'on' : 'now', { anchor: 'end' }).svg);
    const w = LIST_W - (on ? 10 : 0), fill = best > 0 ? Math.min(1, now / best) * w : 0;
    p.push(`<rect x="${LIST_X}" y="${y + 30}" width="${w}" height="6" fill="${on ? '#03130d' : '#a9f0ff'}" fill-opacity=".25"/><rect x="${LIST_X}" y="${y + 30}" width="${fill.toFixed(1)}" height="6" fill="${on ? '#03130d' : '#a9f0ff'}"/>`);
  });
  p.push('</svg>');
  return p.join('\n');
}

// ─────────────────────────── 1. WEEK BOXES ───────────────────────────
// One row per month (newest first), one box per week: days 1-7, 8-14, 15-21, 22-28, 29+.
function generateWeeks(list) {
  const rows = [...list].reverse().flatMap((y) => [
    { year: y.meta.year, total: y.profile.totalContributions },
    // a year without activity is just its heading
    ...(y.profile.totalContributions > 0 ? monthRows(y) : []),
  ]);
  const WIDTH = 480, PAD = 24, LABEL_W = 56, BOX_W = 58, BOX_H = 24, GAP = 5, ROW_H = BOX_H + GAP;
  const FOOT_H = 18;
  const HEIGHT = PAD + rows.length * ROW_H + FOOT_H;
  const boxX = (w) => PAD + LABEL_W + w * (BOX_W + GAP);

  const p = [];
  p.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">`);
  p.push(holoFrame(WIDTH, HEIGHT));
  p.push(`<style>
.year{fill:#e9fcff}
.month{fill:#a9cdd6}
.month-cur{fill:${HOLO[3]}}
.total{fill:#a9f0ff}
.n1,.n2{fill:#ffffff}.n3,.n4{fill:#03130d}
.wire{stroke:#a9f0ff;stroke-opacity:.45;fill:none}.dot{fill:#a9f0ff}
.edge{fill:none;stroke:#a9f0ff}
</style>`);

  let y = PAD;
  for (const row of rows) {
    const textY = y + 17;
    if (!row.month) {
      p.push(text(PAD, textY + 1, row.year, 19, 'year').svg);
      p.push(text(WIDTH - PAD, textY + 1, row.total.toLocaleString(), 19, 'year', { anchor: 'end' }).svg);
      y += ROW_H;
      continue;
    }
    const cur = isCurrentMonth(row.year, row.month);
    const month = text(boxX(0) - 10, textY, row.name.toUpperCase(), 14, cur ? 'month-cur' : 'month', { anchor: 'end', spacing: 0.6 });
    p.push(month.svg);
    if (cur) p.push(`<path d="M${(boxX(0) - 24 - month.width).toFixed(1)} ${y + 8}l8 4.5l-8 4.5z" class="month-cur"/>`);
    const weeks = Math.ceil(new Date(Date.UTC(row.year, row.month, 0)).getUTCDate() / 7);
    for (let w = 0; w < weeks; w++) {
      const days = row.days.filter((d) => weekOf(d.date) === w);
      const at = `x="${boxX(w) + 0.5}" y="${y + 0.5}" width="${BOX_W - 1}" height="${BOX_H - 1}"`;
      if (days.length === 0) { // not here yet
        p.push(`<rect ${at} class="edge" stroke-opacity=".38" stroke-dasharray="3 3"/>`);
        continue;
      }
      const count = sum(days);
      const lv = getLevel(count);
      const label = `<title>${escapeXml(row.name)} ${row.year}, week ${w + 1}: ${count}</title>`;
      if (lv === 0) {
        const tint = HOLO_TINT[Math.floor((row.month - 1) / 3)];
        p.push(`<rect ${at} fill="${tint}" fill-opacity=".13" stroke="${tint}" stroke-opacity=".38">${label}</rect>`);
        continue;
      }
      if (lv > 1) p.push(`<rect ${at} fill="${HOLO[lv - 1]}" opacity="${[0.35, 0.6, 0.9][lv - 2]}" filter="url(#glow)"/>`);
      p.push(`<rect ${at} fill="${HOLO[lv - 1]}" fill-opacity="${HOLO_FILL[lv - 1]}" stroke="${lv > 2 ? '#e9fffa' : HOLO[3]}" stroke-opacity="${[0.55, 0.8, 0.9, 1][lv - 1]}">${label}</rect>`);
      p.push(`<rect x="${boxX(w)}" y="${y}" width="${BOX_W}" height="${BOX_H}" fill="url(#scan)"/>`);
      if (count > 0) p.push(text(boxX(w) + BOX_W / 2, textY, count, 13, `n${lv}`, { anchor: 'middle' }).svg);
    }
    if (row.totalContributions > 0) {
      const total = text(WIDTH - PAD, textY, row.totalContributions, 14, 'total', { anchor: 'end' });
      p.push(total.svg);
      const x0 = boxX(weeks - 1) + BOX_W, x1 = WIDTH - PAD - Math.max(30, Math.ceil(total.width) + 9);
      p.push(`<path d="M${x0} ${y + 12.5}H${x1}" class="wire"/><circle cx="${x1}" cy="${y + 12.5}" r="2" class="dot"/>`);
    }
    y += ROW_H;
  }

  p.push('</svg>');
  return p.join('\n');
}

// ─────────────────────────── WRITE ALL ───────────────────────────
const outputs = [
  ['status.svg', generateStatus()],
  ['weeks.svg', generateWeeks(OPEN_YEARS)],
  ...(FOLDED_YEARS.length ? [['weeks-earlier.svg', generateWeeks(FOLDED_YEARS)]] : []),
];

for (const [name, svg] of outputs) {
  const path = join(ASSETS, name);
  writeFileSync(path, svg, 'utf8');
  console.log(`Generated ${name} (${svg.length} bytes)`);
}

// ─────────────────────────── FOLDED YEARS IN THE README ───────────────────────────
const START = '<!-- folded-years:start (generated by scripts/generate-svg.js) -->';
const END = '<!-- folded-years:end -->';
const folded = FOLDED_YEARS.length === 0 ? '' : `<details>
<summary>${FIRST_YEAR} – ${YEAR - 2}</summary>
<br />
<p align="center">
  <img alt="contributions per week, ${FIRST_YEAR} to ${YEAR - 2}" src="./assets/weeks-earlier.svg" width="600" />
</p>
</details>\n`;

const readmePath = join(ROOT, 'README.md');
const readme = readFileSync(readmePath, 'utf8');
const startAt = readme.indexOf(START);
const endAt = readme.indexOf(END);
if (startAt < 0 || endAt < startAt) throw new Error('README.md is missing the folded-years markers');
writeFileSync(readmePath, `${readme.slice(0, startAt)}${START}\n\n${folded}\n${readme.slice(endAt)}`, 'utf8');
