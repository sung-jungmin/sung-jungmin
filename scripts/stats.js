export const TIMEZONE = 'America/New_York';

export function flattenDays(months) {
  return months.flatMap(m => m.days).sort((a, b) => a.date.localeCompare(b.date));
}

export function todayInEst() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
}

export function calcStreaks(allDays) {
  const today = todayInEst();
  let current = 0, currentStart = null, currentEnd = null;
  let foundFirstNonZero = false;
  for (let i = allDays.length - 1; i >= 0; i--) {
    const d = allDays[i];
    if (d.date > today) continue;
    if (d.count > 0) {
      if (!foundFirstNonZero) currentEnd = d.date;
      foundFirstNonZero = true;
      current++;
      currentStart = d.date;
    } else {
      if (foundFirstNonZero) break;
      if (d.date !== today) break;
    }
  }

  let longest = 0, longestStart = null, longestEnd = null;
  let runLen = 0, runStart = null, runEnd = null;
  for (const d of allDays) {
    if (d.date > today) break;
    if (d.count > 0) {
      if (runLen === 0) runStart = d.date;
      runEnd = d.date;
      runLen++;
      if (runLen > longest) {
        longest = runLen;
        longestStart = runStart;
        longestEnd = runEnd;
      }
    } else {
      runLen = 0;
    }
  }

  return { current, currentStart, currentEnd, longest, longestStart, longestEnd };
}

export function calcBests(allDays, months) {
  let bestDay = null;
  for (const d of allDays) {
    if (d.count > 0 && (!bestDay || d.count > bestDay.count)) bestDay = d;
  }
  let bestMonth = null;
  for (const m of months) {
    if (!bestMonth || m.totalContributions > bestMonth.totalContributions) bestMonth = m;
  }
  let firstActivity = null;
  for (const d of allDays) {
    if (d.count > 0) { firstActivity = d; break; }
  }
  return {
    bestDay: bestDay ? { date: bestDay.date, count: bestDay.count } : null,
    bestMonth: bestMonth && bestMonth.totalContributions > 0
      ? { year: bestMonth.year, month: bestMonth.month, name: bestMonth.name, count: bestMonth.totalContributions }
      : null,
    firstActivity: firstActivity ? { date: firstActivity.date, count: firstActivity.count } : null,
  };
}

export function calcYearProgress(year) {
  const start = new Date(`${year}-01-01T00:00:00-05:00`).getTime();
  const end = new Date(`${year + 1}-01-01T00:00:00-05:00`).getTime();
  return Math.max(0, Math.min(100, ((Date.now() - start) / (end - start)) * 100));
}

export function calcWeekdayDistribution(allDays) {
  // 7 buckets: Mon=0 ... Sun=6 in EST. Uses the same daily counts as the
  // calendar, so this covers EVERY contribution including private org commits.
  const buckets = Array(7).fill(0);
  const fmt = new Intl.DateTimeFormat('en-US', { timeZone: TIMEZONE, weekday: 'short' });
  const weekdayMap = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
  for (const d of allDays) {
    if (d.count === 0) continue;
    // Parse date as EST noon to avoid DST boundary ambiguity.
    const date = new Date(`${d.date}T12:00:00-05:00`);
    const wkPart = fmt.formatToParts(date).find(p => p.type === 'weekday');
    if (!wkPart) continue;
    const dow = weekdayMap[wkPart.value];
    if (dow !== undefined) buckets[dow] += d.count;
  }
  return buckets;
}
