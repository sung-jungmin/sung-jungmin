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
const activeDays = allDays.filter((d) => d.count > 0).length;
const streak = calcStreaks(allDays);

const ASSETS = join(ROOT, 'assets');
mkdirSync(ASSETS, { recursive: true });

// ─── Typography ───
const FONT_SANS = "'Styrene B', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";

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
// A ring of the last 52 weeks, wired to a list of "now / personal best".
function generateStatus() {
  const WIDTH = 600, HEIGHT = 440, PAD = 24, CX = 146, CY = 248, LIST_X = 322, LIST_W = WIDTH - PAD - LIST_X;
  const past = allDays.filter((d) => d.date <= TODAY);
  const ring = Array.from({ length: 52 }, (_, i) => sum(past.slice(Math.max(0, past.length - (52 - i) * 7), past.length - (51 - i) * 7)));

  const month = allMonths.find((m) => isCurrentMonth(m.year, m.month));
  const monthWeeks = allMonths.flatMap((m) => [0, 1, 2, 3, 4].map((w) => sum(m.days.filter((d) => weekOf(d.date) === w))));
  const thisWeek = sum((month?.days ?? []).filter((d) => weekOf(d.date) === weekOf(TODAY)));
  const step = grandTotal < 1000 ? 100 : 500;
  const rows = [
    ['this week', thisWeek, Math.max(...monthWeeks)],
    ['this month', month?.totalContributions ?? 0, Math.max(...allMonths.map((m) => m.totalContributions))],
    ['this year', current.profile.totalContributions, Math.max(...years.map((y) => y.profile.totalContributions))],
    ['streak', streak.current, streak.longest],
    ['next goal', grandTotal, (Math.floor(grandTotal / step) + 1) * step],
  ];

  const p = [];
  p.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" font-family="${FONT_SANS}">`);
  p.push(holoFrame(WIDTH, HEIGHT));
  p.push(`<defs><linearGradient id="cone" x2="0" y1="1" y2="0"><stop stop-color="#a9f0ff" stop-opacity=".32"/><stop offset="1" stop-color="#a9f0ff" stop-opacity="0"/></linearGradient></defs>
<style>
.title{fill:#e9fcff;font-size:28px;font-weight:700;letter-spacing:-0.5px}
.sub{fill:#a9cdd6;font-size:16px}
.chip{fill:#03130d;font-size:17px;font-weight:700}
.name{fill:#e9fcff;font-size:17px;font-weight:700;letter-spacing:.8px}
.now{fill:#a9f0ff;font-size:17px;font-weight:700}.best{fill:#8fb4be;font-size:15px;font-weight:500}
.on{fill:#03130d}
.total{fill:#e9fcff;font-size:38px;font-weight:700;letter-spacing:-1px}
.wire{fill:none;stroke:#a9f0ff;stroke-opacity:.5}.wire-on{fill:none;stroke:${HOLO[3]};stroke-width:1.6}
.spin{animation:spin 60s linear infinite;transform-origin:${CX}px ${CY}px}
@keyframes spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.spin{animation:none}}
</style>`);

  p.push(`<text x="${PAD}" y="50" class="title">lowkey just commits</text><text x="${PAD}" y="76" class="sub">highkey trying to ship · always learning fr</text>`);
  const chip = `showed up ${activeDays.toLocaleString()} days`, chipW = chip.length * 9.2 + 24;
  p.push(`<rect x="${WIDTH - PAD - chipW}" y="28" width="${chipW}" height="34" fill="${HOLO[3]}"/><rect x="${WIDTH - PAD - chipW}" y="28" width="${chipW}" height="2" fill="#fff"/><text x="${WIDTH - PAD - chipW / 2}" y="51" class="chip" text-anchor="middle">${chip}</text>`);

  // ring: one spoke per week, clockwise, this week at the top
  p.push(`<path d="M${CX - 18} 412L${CX - 108} ${CY + 40}H${CX + 108}L${CX + 18} 412Z" fill="url(#cone)"/><ellipse cx="${CX}" cy="412" rx="62" ry="8" fill="none" stroke="#a9f0ff" stroke-opacity=".6"/><ellipse cx="${CX}" cy="412" rx="22" ry="3.5" fill="#a9f0ff" filter="url(#soft)"/>`);
  p.push(`<circle cx="${CX}" cy="${CY}" r="119" fill="none" stroke="#a9f0ff" stroke-opacity=".5" stroke-dasharray="2 9" class="spin"/><circle cx="${CX}" cy="${CY}" r="58" fill="#05141a" fill-opacity=".7" stroke="#a9f0ff" stroke-opacity=".5"/>`);
  ring.forEach((n, i) => {
    const lv = getLevel(n), len = [8, 17, 27, 38, 48][lv];
    const at = `x="${CX - 3}" y="${CY - 63 - len}" width="6" height="${len}" transform="rotate(${((i + 1) * 360) / 52} ${CX} ${CY})"`;
    if (lv > 2) p.push(`<rect ${at} fill="${HOLO[lv - 1]}" opacity=".7" filter="url(#soft)"/>`);
    p.push(lv ? `<rect ${at} fill="${HOLO[lv - 1]}" fill-opacity="${Math.max(0.7, HOLO_FILL[lv - 1])}"/>` : `<rect ${at} fill="#2f9fd0" fill-opacity=".4"/>`);
  });
  p.push(`<text x="${CX}" y="${CY + 8}" class="total" text-anchor="middle">${sum(ring.map((count) => ({ count }))).toLocaleString()}</text><text x="${CX}" y="${CY + 29}" class="best" text-anchor="middle">52 weeks</text>`);

  rows.forEach(([name, now, best], i) => {
    const on = i === rows.length - 1, y = 112 + i * 62, mid = y + 23, angle = (-46 + i * 23) * Math.PI / 180;
    const x0 = CX + 119 * Math.cos(angle), y0 = CY + 119 * Math.sin(angle);
    p.push(`<path d="M${x0.toFixed(1)} ${y0.toFixed(1)}L${LIST_X - 32} ${mid}H${LIST_X - 12}" class="${on ? 'wire-on' : 'wire'}"/><circle cx="${x0.toFixed(1)}" cy="${y0.toFixed(1)}" r="3" fill="${on ? HOLO[3] : '#a9f0ff'}"/>`);
    if (on) p.push(`<rect x="${LIST_X - 12}" y="${y - 6}" width="${LIST_W + 12}" height="58" fill="${HOLO[3]}" opacity=".5" filter="url(#glow)"/><rect x="${LIST_X - 12}" y="${y - 6}" width="${LIST_W + 12}" height="58" fill="${HOLO[3]}"/>`);
    p.push(`<text x="${LIST_X}" y="${y + 18}" class="name${on ? ' on' : ''}">${name.toUpperCase()}</text>`);
    p.push(`<text x="${WIDTH - PAD - (on ? 10 : 0)}" y="${y + 18}" class="now${on ? ' on' : ''}" text-anchor="end">${now.toLocaleString()}<tspan class="best${on ? ' on' : ''}"> / ${best.toLocaleString()}</tspan></text>`);
    const w = LIST_W - (on ? 10 : 0), fill = best > 0 ? Math.min(1, now / best) * w : 0;
    p.push(`<rect x="${LIST_X}" y="${y + 30}" width="${w}" height="6" fill="${on ? '#03130d' : '#a9f0ff'}" fill-opacity=".25"/><rect x="${LIST_X}" y="${y + 30}" width="${fill.toFixed(1)}" height="6" fill="${on ? '#03130d' : '#a9f0ff'}"/>`);
  });
  p.push(`<text x="${WIDTH - PAD}" y="106" class="best" text-anchor="end">now / personal best</text>`);
  p.push('</svg>');
  return p.join('\n');
}

// ─────────────────────────── 1. WEEK BOXES ───────────────────────────
// One row per month (newest first), one box per week: days 1-7, 8-14, 15-21, 22-28, 29+.
// The folded chart holds every older year and skips the big title and legend.
function generateWeeks(list, folded = false) {
  const rows = [...list].reverse().flatMap((y) => [
    { year: y.meta.year, total: y.profile.totalContributions },
    // a year without activity is just its heading
    ...(y.profile.totalContributions > 0 ? monthRows(y) : []),
  ]);
  const WIDTH = 480, PAD = 24, LABEL_W = 56, BOX_W = 58, BOX_H = 24, GAP = 5, ROW_H = BOX_H + GAP;
  const HEADER_H = folded ? 24 : 84, FOOT_H = folded ? 18 : 52;
  const HEIGHT = PAD + HEADER_H + rows.length * ROW_H + FOOT_H;
  const boxX = (w) => PAD + LABEL_W + w * (BOX_W + GAP);

  const p = [];
  p.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" font-family="${FONT_SANS}">`);
  p.push(holoFrame(WIDTH, HEIGHT));
  p.push(`<style>
.title{fill:#e9fcff;font-size:26px;font-weight:700;letter-spacing:-0.4px}
.subtitle{fill:${HOLO[3]};font-size:14px;font-weight:600}
.muted{fill:#8fb4be;font-size:12px}
.year{fill:#e9fcff;font-size:19px;font-weight:700}
.month{fill:#a9cdd6;font-size:14px;font-weight:600}
.month-cur{fill:${HOLO[3]};font-size:14px;font-weight:700}
.total{fill:#a9f0ff;font-size:14px;font-weight:700}
.n{font-size:13px;font-weight:700}.n1,.n2{fill:#ffffff}.n3,.n4{fill:#03130d}
.wire{stroke:#a9f0ff;stroke-opacity:.45;fill:none}.dot{fill:#a9f0ff}
.edge{fill:none;stroke:#a9f0ff}
</style>`);
  if (!folded) {
    p.push(`<text x="${PAD}" y="${PAD + 22}" class="title">week by week</text>`);
    p.push(`<text x="${PAD}" y="${PAD + 46}" class="subtitle">${grandTotal.toLocaleString()} W's since ${FIRST_YEAR}</text>`);
  }
  for (let w = 0; w < 5; w++) {
    p.push(`<text x="${boxX(w) + BOX_W / 2}" y="${PAD + HEADER_H - 10}" class="muted" text-anchor="middle">wk ${w + 1}</text>`);
  }

  let y = PAD + HEADER_H;
  for (const row of rows) {
    const textY = y + 17;
    if (!row.month) {
      p.push(`<text x="${PAD}" y="${textY + 1}" class="year">${row.year}</text>`);
      p.push(`<text x="${boxX(0)}" y="${textY}" class="muted">${row.total.toLocaleString()} W's</text>`);
      y += ROW_H;
      continue;
    }
    const cur = isCurrentMonth(row.year, row.month);
    p.push(`<text x="${boxX(0) - 10}" y="${textY}" class="${cur ? 'month-cur' : 'month'}" text-anchor="end">${cur ? '▸ ' : ''}${escapeXml(row.name)}</text>`);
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
      if (count > 0) p.push(`<text x="${boxX(w) + BOX_W / 2}" y="${textY}" class="n n${lv}" text-anchor="middle">${count}</text>`);
    }
    if (row.totalContributions > 0) {
      p.push(`<text x="${WIDTH - PAD}" y="${textY}" class="total" text-anchor="end">${row.totalContributions}</text>`);
      const x0 = boxX(weeks - 1) + BOX_W, x1 = WIDTH - PAD - 30;
      p.push(`<path d="M${x0} ${y + 12.5}H${x1}" class="wire"/><circle cx="${x1}" cy="${y + 12.5}" r="2" class="dot"/>`);
    }
    y += ROW_H;
  }

  if (folded) return [...p, '</svg>'].join('\n');

  const footY = y + 24;
  p.push(`<text x="${PAD}" y="${footY}" class="muted">less</text>`);
  for (let i = 0; i < 5; i++) {
    const fill = i ? HOLO[i - 1] : HOLO_TINT[1];
    p.push(`<rect x="${PAD + 30.5 + i * 20}" y="${footY - 11.5}" width="15" height="15" fill="${fill}" fill-opacity="${i ? HOLO_FILL[i - 1] : 0.13}" stroke="${fill}" stroke-opacity="${i ? 1 : 0.4}"/>`);
  }
  p.push(`<text x="${PAD + 134}" y="${footY}" class="muted">more</text>`);
  const updated = new Date(current.meta.generatedAt).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York',
  });
  p.push(`<text x="${WIDTH - PAD}" y="${footY}" class="muted" text-anchor="end">↻ refreshed ${escapeXml(updated)}</text>`);
  p.push('</svg>');
  return p.join('\n');
}

// ─────────────────────────── WRITE ALL ───────────────────────────
const outputs = [
  ['status.svg', generateStatus()],
  ['weeks.svg', generateWeeks(OPEN_YEARS)],
  ...(FOLDED_YEARS.length ? [['weeks-earlier.svg', generateWeeks(FOLDED_YEARS, true)]] : []),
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
<summary>earlier years · ${FOLDED_YEARS.reduce((s, y) => s + y.profile.totalContributions, 0).toLocaleString()} W's</summary>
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
