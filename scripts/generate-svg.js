import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { flattenDays, todayInEst, calcStreaks, calcBests, calcYearProgress, calcWeekdayDistribution } from './stats.js';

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

// Personal bests, streak and weekday chart run across every year.
const allMonths = years.flatMap((y) => y.months.map((m) => ({ ...m, year: y.meta.year })));
const allDays = flattenDays(allMonths);
const grandTotal = years.reduce((s, y) => s + y.profile.totalContributions, 0);
const allTime = {
  streak: calcStreaks(allDays),
  bests: calcBests(allDays, allMonths),
  weekdayDistribution: calcWeekdayDistribution(allDays),
};

const ASSETS = join(ROOT, 'assets');
mkdirSync(ASSETS, { recursive: true });

// ─── Typography stacks (Anthropic-style: Tiempos serif + Styrene sans) ───
const FONT_SANS = "'Styrene B', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";
const FONT_SERIF = "'Tiempos Headline', 'Source Serif Pro', Georgia, 'Times New Roman', serif";

function escapeXml(s) {
  return String(s).replace(/[<>&"']/g, (ch) =>
    ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[ch])
  );
}

function fmtDate(yyyymmdd) {
  if (!yyyymmdd) return '—';
  const [y, m, d] = yyyymmdd.split('-');
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return `${months[parseInt(m,10)-1]} ${parseInt(d,10)}, ${y}`;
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

// ─────────────────────────── -1. TAGLINE HERO ───────────────────────────
function generateTagline() {
  const WIDTH = 900, HEIGHT = 280;
  const cx = WIDTH / 2;

  const p = [];
  p.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" font-family="${FONT_SANS}">`);
  p.push(`<style>
.line{fill:#181818;font-size:48px;font-weight:400;font-family:${FONT_SERIF};letter-spacing:-0.6px}
.sep{fill:#CC785C;font-size:24px}
@media (prefers-color-scheme: dark){
.line{fill:#F0EEE6}.sep{fill:#E5947A}}
</style>`);

  // Three lines stacked vertically with coral separator dots between
  p.push(`<text x="${cx}" y="68" class="line" text-anchor="middle">🛠 lowkey just commits</text>`);
  p.push(`<text x="${cx}" y="104" class="sep" text-anchor="middle">·</text>`);
  p.push(`<text x="${cx}" y="160" class="line" text-anchor="middle">🌱 highkey trying to ship</text>`);
  p.push(`<text x="${cx}" y="196" class="sep" text-anchor="middle">·</text>`);
  p.push(`<text x="${cx}" y="252" class="line" text-anchor="middle">☕ always learning fr</text>`);

  p.push('</svg>');
  return p.join('\n');
}

// ─────────────────────────── 0. STATS HERO ───────────────────────────
function generateStatsHero() {
  const WIDTH = 900, HEIGHT = 230;
  const total = current.profile.totalContributions;
  const streak = allTime.streak.current;
  const wd = calcWeekdayDistribution(flattenDays(current.months));
  let peakIdx = 0;
  for (let i = 1; i < 7; i++) if (wd[i] > wd[peakIdx]) peakIdx = i;
  const peakDay = wd[peakIdx] > 0 ? ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][peakIdx] : '—';
  const progress = calcYearProgress(YEAR);
  // The first week is too short to project a whole year from.
  const pace = progress > 2 ? Math.round(total / (progress / 100)) : 0;

  const p = [];
  p.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" font-family="${FONT_SANS}">`);
  p.push(`<style>
.label{fill:#5A574E;font-size:12px;font-weight:600;letter-spacing:1.4px;text-transform:uppercase}
.num{fill:#181818;font-size:68px;font-weight:400;letter-spacing:-2.5px;font-family:${FONT_SERIF}}
.num-coral{fill:#CC785C;font-size:68px;font-weight:400;letter-spacing:-2.5px;font-family:${FONT_SERIF}}
.num-text{fill:#181818;font-size:48px;font-weight:400;letter-spacing:-0.5px;font-family:${FONT_SERIF}}
.unit{fill:#5A574E;font-size:13px}
.divider{stroke:#E0DCC9;stroke-width:1}
.progress-label{fill:#181818;font-size:13px;font-weight:600;letter-spacing:0.6px;text-transform:uppercase}
.progress-meta{fill:#5A574E;font-size:13px}
.progress-pct{fill:#CC785C;font-size:14px;font-weight:700;font-family:${FONT_SERIF}}
.bar-bg{fill:#E0DCC9}
.bar-fill{fill:#CC785C}
.tick{stroke:#C9C2AB;stroke-width:1.2}
.pulse{animation:pulse 2.6s ease-in-out infinite}
@keyframes pulse{0%,100%{opacity:1}50%{opacity:.55}}
@media (prefers-reduced-motion: reduce){.pulse{animation:none}}
@media (prefers-color-scheme: dark){
.label{fill:#A19E92}.num{fill:#F0EEE6}.num-coral{fill:#E5947A}.num-text{fill:#F0EEE6}
.unit{fill:#A19E92}.divider{stroke:#3D3A33}
.progress-label{fill:#F0EEE6}.progress-meta{fill:#A19E92}.progress-pct{fill:#E5947A}
.bar-bg{fill:#3D3A33}.bar-fill{fill:#E5947A}.tick{stroke:#4D4A40}
}
</style>`);

  const cols = [
    { x: 150, label: 'total contributions',  value: total.toLocaleString(), valueClass: 'num',       unit: `W's in ${YEAR} so far` },
    { x: 450, label: 'on streak rn',         value: streak.toString(),       valueClass: 'num-coral', unit: streak === 0 ? 'go touch grass' : streak === 1 ? 'day going' : 'days going', pulse: streak > 0 },
    { x: 750, label: 'peak grind day',       value: peakDay,                 valueClass: 'num-text',  unit: peakDay === '—' ? 'no data yet' : 'most active weekday' },
  ];

  p.push(`<line x1="300" y1="42" x2="300" y2="146" class="divider"/>`);
  p.push(`<line x1="600" y1="42" x2="600" y2="146" class="divider"/>`);

  for (const c of cols) {
    p.push(`<text x="${c.x}" y="58" class="label" text-anchor="middle">${escapeXml(c.label)}</text>`);
    if (c.pulse) {
      p.push(`<text x="${c.x}" y="120" class="${c.valueClass} pulse" text-anchor="middle">${escapeXml(c.value)}</text>`);
    } else {
      p.push(`<text x="${c.x}" y="120" class="${c.valueClass}" text-anchor="middle">${escapeXml(c.value)}</text>`);
    }
    p.push(`<text x="${c.x}" y="142" class="unit" text-anchor="middle">${escapeXml(c.unit)}</text>`);
  }

  const barX = 80, barW = WIDTH - 160;
  p.push(`<line x1="${barX}" y1="166" x2="${barX + barW}" y2="166" class="divider"/>`);

  const barY = 196, barH = 10;
  p.push(`<text x="${barX}" y="${barY - 8}" class="progress-label">${YEAR} progress</text>`);
  p.push(`<text x="${barX + barW}" y="${barY - 8}" class="progress-pct" text-anchor="end">${progress.toFixed(1)}%</text>`);
  if (pace > 0) {
    p.push(`<text x="${barX + barW / 2}" y="${barY - 8}" class="progress-meta" text-anchor="middle">on pace for ~${pace.toLocaleString()} by EOY</text>`);
  }
  p.push(`<rect x="${barX}" y="${barY}" width="${barW}" height="${barH}" rx="5" class="bar-bg"/>`);
  p.push(`<rect x="${barX}" y="${barY}" width="${(progress/100) * barW}" height="${barH}" rx="5" class="bar-fill"/>`);
  for (let q = 1; q <= 3; q++) {
    const tx = barX + (q / 4) * barW;
    p.push(`<line x1="${tx}" y1="${barY + barH + 3}" x2="${tx}" y2="${barY + barH + 8}" class="tick"/>`);
  }

  p.push('</svg>');
  return p.join('\n');
}

// ─────────────────────────── 1. WEEK BOXES ───────────────────────────
// Hologram look: translucent glass boxes with light edges over a faint grid and scan lines.
const HOLO = ['#12806a', '#14a583', '#13cb9b', '#16f0b4'];      // levels 1-4
const HOLO_FILL = [0.42, 0.62, 0.85, 1];
const HOLO_TINT = ['#39c0e0', '#2f9fd0', '#4f7fe0', '#8a78e8'];  // empty boxes, by quarter

// One row per month (newest first), one box per week: days 1-7, 8-14, 15-21, 22-28, 29+.
// A folded year has its name and total in the README, so its chart is rows only.
function generateWeeks(list, folded = false) {
  const rows = [...list].reverse().flatMap((y) => [
    ...(folded ? [] : [{ year: y.meta.year, total: y.profile.totalContributions }]),
    ...monthRows(y),
  ]);
  const WIDTH = 480, PAD = 24, LABEL_W = 56, BOX_W = 58, BOX_H = 24, GAP = 5, ROW_H = BOX_H + GAP;
  const HEADER_H = folded ? 24 : 84, FOOT_H = folded ? 18 : 52;
  const HEIGHT = PAD + HEADER_H + rows.length * ROW_H + FOOT_H;
  const boxX = (w) => PAD + LABEL_W + w * (BOX_W + GAP);
  const getLevel = (c) => c === 0 ? 0 : c <= 5 ? 1 : c <= 15 ? 2 : c <= 30 ? 3 : 4;

  const p = [];
  p.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" font-family="${FONT_SANS}">`);
  p.push(`<defs>
<linearGradient id="bg" x2="0" y2="1"><stop stop-color="#08222c"/><stop offset=".5" stop-color="#05141a"/><stop offset="1" stop-color="#061c25"/></linearGradient>
<linearGradient id="beam" x2="0" y2="1"><stop stop-color="#a9f0ff" stop-opacity="0"/><stop offset=".85" stop-color="#a9f0ff" stop-opacity=".10"/><stop offset="1" stop-color="#a9f0ff" stop-opacity=".28"/></linearGradient>
<pattern id="grid" width="29" height="29" patternUnits="userSpaceOnUse"><path d="M29 0H0V29" fill="none" stroke="#a9f0ff" stroke-opacity=".075"/></pattern>
<pattern id="scan" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="1.4" fill="#02090c" fill-opacity=".30"/></pattern>
<filter id="glow" x="-40%" y="-90%" width="180%" height="280%"><feGaussianBlur stdDeviation="5"/></filter>
<filter id="soft" x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
</defs>
<style>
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
.beam{animation:sweep 9s linear infinite}
@keyframes sweep{from{transform:translateY(-120px)}to{transform:translateY(${HEIGHT}px)}}
@media (prefers-reduced-motion:reduce){.beam{display:none}}
</style>
<rect width="${WIDTH}" height="${HEIGHT}" fill="url(#bg)"/><rect width="${WIDTH}" height="${HEIGHT}" fill="url(#grid)"/>
<rect class="beam" width="${WIDTH}" height="120" fill="url(#beam)"/>
<rect width="${WIDTH}" height="2" fill="#a9f0ff" filter="url(#soft)"/>`);
  if (!folded) {
    p.push(`<text x="${PAD}" y="${PAD + 22}" class="title">week by week · newest first</text>`);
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
      const days = row.days.filter((d) => Math.floor((Number(d.date.slice(8)) - 1) / 7) === w);
      const at = `x="${boxX(w) + 0.5}" y="${y + 0.5}" width="${BOX_W - 1}" height="${BOX_H - 1}"`;
      if (days.length === 0) { // not here yet
        p.push(`<rect ${at} class="edge" stroke-opacity=".38" stroke-dasharray="3 3"/>`);
        continue;
      }
      const count = days.reduce((s, d) => s + d.count, 0);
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
  p.push(`<text x="${WIDTH - PAD}" y="${footY}" class="muted" text-anchor="end">↻ refreshed ${escapeXml(updated)} (EST)</text>`);
  p.push('</svg>');
  return p.join('\n');
}

// ─────────────────────────── 3. WEEKDAY ACTIVITY ───────────────────────────
function generateActivity() {
  const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const dayFull = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
  const buckets = allTime.weekdayDistribution;
  const total = buckets.reduce((s, v) => s + v, 0);
  const max = Math.max(1, ...buckets);

  const WIDTH = 900;
  const PAD = 40;
  const HEAD_H = 80;
  const ROW_H = 44;
  const ROWS = 7;
  const FOOT_H = 36;
  const HEIGHT = PAD + HEAD_H + ROWS * ROW_H + FOOT_H + PAD;

  const LABEL_W = 60;
  const COUNT_W = 140;
  const BAR_LEFT = PAD + LABEL_W;
  const BAR_AREA = WIDTH - PAD - LABEL_W - COUNT_W - PAD;
  const BAR_H = 24;

  const getLevel = (c) => {
    if (c === 0) return 0;
    const r = c / max;
    if (r <= 0.25) return 1;
    if (r <= 0.50) return 2;
    if (r <= 0.75) return 3;
    return 4;
  };

  let peakIdx = 0;
  for (let i = 1; i < 7; i++) if (buckets[i] > buckets[peakIdx]) peakIdx = i;
  const peakPct = total > 0 ? (buckets[peakIdx] / total) * 100 : 0;

  const p = [];
  p.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" font-family="${FONT_SANS}">`);
  p.push(`<style>
.title{fill:#181818;font-size:26px;font-weight:400;font-family:${FONT_SERIF};letter-spacing:-0.4px}
.subtitle{fill:#5A574E;font-size:14px}
.day-label{fill:#5A574E;font-size:15px;font-weight:600}
.day-label-peak{fill:#CC785C;font-size:15px;font-weight:700}
.count{fill:#5A574E;font-size:14px}
.pct{fill:#181818;font-size:14px;font-weight:700;font-family:${FONT_SERIF}}
.pct-peak{fill:#CC785C;font-size:14px;font-weight:700;font-family:${FONT_SERIF}}
.foot{fill:#5A574E;font-size:13px}
.foot-accent{fill:#CC785C;font-size:14px;font-weight:700;font-family:${FONT_SERIF}}
.bar-bg{fill:#EEE9DC}
.avg-line{stroke:#A19E92;stroke-width:1.2;stroke-dasharray:3 3}
.peak-ring{fill:none;stroke:#CC785C;stroke-width:1.6}
.b0{fill:#EEE9DC}.b1{fill:#F0D5B4}.b2{fill:#E5B388}.b3{fill:#CC785C}.b4{fill:#A85A3F}
@media (prefers-color-scheme: dark){
.title{fill:#F0EEE6}.subtitle{fill:#A19E92}.day-label{fill:#A19E92}.day-label-peak{fill:#E5947A}
.count{fill:#A19E92}.pct{fill:#F0EEE6}.pct-peak{fill:#E5947A}
.foot{fill:#A19E92}.foot-accent{fill:#E5947A}.bar-bg{fill:#33312B}
.avg-line{stroke:#5A574E}.peak-ring{stroke:#E5947A}
.b0{fill:#33312B}.b1{fill:#3D2E22}.b2{fill:#7A4A33}.b3{fill:#CC785C}.b4{fill:#E5947A}}
</style>`);

  p.push(`<text x="${PAD}" y="${PAD + 22}" class="title">when i actually lock in · EST</text>`);
  p.push(`<text x="${PAD}" y="${PAD + 48}" class="subtitle">${total.toLocaleString()} W's since ${FIRST_YEAR} · all contributions counted (private org repos too, no cap)</text>`);

  const refValue = total / 7;
  if (total > 0 && refValue > 0) {
    const refX = BAR_LEFT + (refValue / max) * BAR_AREA;
    const refTop = PAD + HEAD_H - 6;
    const refBot = PAD + HEAD_H + ROWS * ROW_H + 4;
    p.push(`<line x1="${refX}" y1="${refTop}" x2="${refX}" y2="${refBot}" class="avg-line"><title>even distribution = ${(100/7).toFixed(1)}% per day</title></line>`);
  }

  let y = PAD + HEAD_H;
  let peakY = 0, peakBw = 0;
  for (let i = 0; i < 7; i++) {
    const cnt = buckets[i];
    const pct = total > 0 ? (cnt / total) * 100 : 0;
    const bw = max > 0 ? (cnt / max) * BAR_AREA : 0;
    const isPeak = i === peakIdx && cnt > 0;
    const cy = y + BAR_H + 4;
    const lblClass = isPeak ? 'day-label-peak' : 'day-label';
    const pctClass = isPeak ? 'pct-peak' : 'pct';

    p.push(`<text x="${PAD + LABEL_W - 10}" y="${cy}" class="${lblClass}" text-anchor="end">${dayNames[i]}</text>`);
    p.push(`<rect x="${BAR_LEFT}" y="${y + 6}" width="${BAR_AREA}" height="${BAR_H}" rx="4" class="bar-bg"/>`);
    if (bw > 0.5) {
      const lv = getLevel(cnt);
      p.push(`<rect x="${BAR_LEFT}" y="${y + 6}" width="${bw}" height="${BAR_H}" rx="4" class="b${lv}"><title>${dayFull[i]}: ${cnt} contribution${cnt === 1 ? '' : 's'} (${pct.toFixed(1)}%)</title></rect>`);
    }
    if (isPeak && bw > 0.5) {
      peakY = y + 6;
      peakBw = bw;
    }
    p.push(`<text x="${WIDTH - PAD - 58}" y="${cy}" class="count" text-anchor="end">${cnt}</text>`);
    p.push(`<text x="${WIDTH - PAD}" y="${cy}" class="${pctClass}" text-anchor="end">${pct.toFixed(1)}%</text>`);

    y += ROW_H;
  }

  if (peakBw > 0.5) {
    p.push(`<rect x="${BAR_LEFT - 2}" y="${peakY - 2}" width="${peakBw + 4}" height="${BAR_H + 4}" rx="5" class="peak-ring"/>`);
  }

  const footY = y + 24;
  if (total > 0) {
    p.push(`<text x="${PAD}" y="${footY}" class="foot">peak grind day: <tspan class="foot-accent">${dayFull[peakIdx]}</tspan> · ${peakPct.toFixed(1)}% of the chaos · dashed line = even split</text>`);
  } else {
    p.push(`<text x="${PAD}" y="${footY}" class="foot">no activity yet · just got started</text>`);
  }

  p.push('</svg>');
  return p.join('\n');
}

// ─────────────────────────── 4. PERSONAL BESTS ───────────────────────────
function generateBests() {
  const WIDTH = 900, HEIGHT = 200;
  const b = allTime.bests;
  const s = allTime.streak;
  const isActive = (s.current || 0) > 0;

  const cards = [
    {
      icon: '🏆',
      label: 'best day',
      value: b.bestDay ? `${b.bestDay.count}` : '—',
      unit: b.bestDay ? `W's on ${fmtDate(b.bestDay.date)}` : 'no data yet',
      featured: false,
    },
    {
      icon: '📅',
      label: 'best month',
      value: b.bestMonth ? `${b.bestMonth.count}` : '—',
      unit: b.bestMonth ? `in ${b.bestMonth.name} ${b.bestMonth.year}` : 'no data yet',
      featured: false,
    },
    {
      icon: '🔥',
      label: 'streak',
      value: `${s.longest || 0}`,
      unit: (() => {
        if (s.longest === 0 && (s.current || 0) === 0) return 'no streak yet';
        const maxLabel = `day${s.longest === 1 ? '' : 's'} max`;
        if ((s.current || 0) > 0) {
          return `${maxLabel} · 🔥 ${s.current} active rn`;
        }
        return `${maxLabel} · cooling off`;
      })(),
      featured: true,
      pulse: isActive,
    },
    {
      icon: '🚀',
      label: 'first activity',
      value: b.firstActivity ? fmtDate(b.firstActivity.date).split(',')[0] : '—',
      unit: b.firstActivity ? `kicked off ${b.firstActivity.date.slice(0, 4)}` : 'not started',
      featured: false,
    },
  ];

  const COLS = 4;
  const GAP = 18;
  const PAD = 22;
  const CARD_W = (WIDTH - PAD * 2 - GAP * (COLS - 1)) / COLS;
  const CARD_H = HEIGHT - PAD * 2;

  const p = [];
  p.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" font-family="${FONT_SANS}">`);
  p.push(`<style>
.card{fill:#FAF9F5;stroke:#E0DCC9;stroke-width:1}
.card-featured{fill:#FAF9F5;stroke:#CC785C;stroke-width:1.8}
.accent-bar{fill:#CC785C}
.card-icon{font-size:24px}
.card-icon-pulse{font-size:24px;animation:flicker 1.8s ease-in-out infinite}
@keyframes flicker{0%,100%{opacity:1}50%{opacity:.55}}
@media (prefers-reduced-motion: reduce){.card-icon-pulse{animation:none}}
.card-label{fill:#5A574E;font-size:12px;font-weight:600;letter-spacing:1.2px;text-transform:uppercase}
.card-value{fill:#181818;font-size:44px;font-weight:400;letter-spacing:-1.2px;font-family:${FONT_SERIF}}
.card-value-coral{fill:#CC785C;font-size:44px;font-weight:400;letter-spacing:-1.2px;font-family:${FONT_SERIF}}
.card-unit{fill:#5A574E;font-size:12px}
.divider-thin{stroke:#E0DCC9;stroke-width:1}
@media (prefers-color-scheme: dark){
.card{fill:#26241F;stroke:#3D3A33}
.card-featured{fill:#2A2722;stroke:#E5947A}
.accent-bar{fill:#E5947A}
.card-label{fill:#A19E92}.card-value{fill:#F0EEE6}.card-value-coral{fill:#E5947A}.card-unit{fill:#A19E92}
.divider-thin{stroke:#3D3A33}}
</style>`);

  for (let i = 0; i < COLS; i++) {
    const c = cards[i];
    const x = PAD + i * (CARD_W + GAP);
    const valueClass = c.featured ? 'card-value-coral' : 'card-value';
    const cardClass = c.featured ? 'card-featured' : 'card';
    const iconClass = c.pulse ? 'card-icon-pulse' : 'card-icon';

    p.push(`<rect x="${x}" y="${PAD}" width="${CARD_W}" height="${CARD_H}" rx="14" class="${cardClass}"/>`);
    if (c.featured) {
      p.push(`<rect x="${x + 16}" y="${PAD}" width="48" height="4" rx="2" class="accent-bar"/>`);
    }
    p.push(`<text x="${x + 20}" y="${PAD + 44}" class="${iconClass}">${c.icon}</text>`);
    p.push(`<text x="${x + 56}" y="${PAD + 44}" class="card-label">${escapeXml(c.label)}</text>`);
    p.push(`<line x1="${x + 20}" y1="${PAD + 56}" x2="${x + CARD_W - 20}" y2="${PAD + 56}" class="divider-thin"/>`);
    p.push(`<text x="${x + 20}" y="${PAD + 110}" class="${valueClass}">${escapeXml(c.value)}</text>`);
    p.push(`<text x="${x + 20}" y="${PAD + 134}" class="card-unit">${escapeXml(c.unit)}</text>`);
  }

  p.push('</svg>');
  return p.join('\n');
}

// ─────────────────────────── WRITE ALL ───────────────────────────
const outputs = [
  ['tagline.svg', generateTagline()],
  ['stats-hero.svg', generateStatsHero()],
  ['activity.svg', generateActivity()],
  ['bests.svg', generateBests()],
  ['weeks.svg', generateWeeks(OPEN_YEARS)],
  ...FOLDED_YEARS.filter((y) => y.profile.totalContributions > 0)
    .map((y) => [`weeks-${y.meta.year}.svg`, generateWeeks([y], true)]),
];

for (const [name, svg] of outputs) {
  const path = join(ASSETS, name);
  writeFileSync(path, svg, 'utf8');
  console.log(`Generated ${name} (${svg.length} bytes)`);
}

// ─────────────────────────── FOLDED YEARS IN THE README ───────────────────────────
const START = '<!-- folded-years:start (generated by scripts/generate-svg.js) -->';
const END = '<!-- folded-years:end -->';
const folded = [...FOLDED_YEARS].reverse().map(({ meta: { year }, profile: { totalContributions: n } }) =>
  n === 0
    ? `<p align="center"><sub>${year} · no activity</sub></p>\n`
    : `<details>
<summary><strong>${year}</strong> · ${n.toLocaleString()} W's</summary>
<br />
<p align="center">
  <img alt="${year} contributions per week, newest month first" src="./assets/weeks-${year}.svg" width="480" />
</p>
</details>\n`).join('\n');

const readmePath = join(ROOT, 'README.md');
const readme = readFileSync(readmePath, 'utf8');
const startAt = readme.indexOf(START);
const endAt = readme.indexOf(END);
if (startAt < 0 || endAt < startAt) throw new Error('README.md is missing the folded-years markers');
writeFileSync(readmePath, `${readme.slice(0, startAt)}${START}\n\n${folded}\n${readme.slice(endAt)}`, 'utf8');
