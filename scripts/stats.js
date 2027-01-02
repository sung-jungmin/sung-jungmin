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
