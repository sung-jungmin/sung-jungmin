import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TIMEZONE, todayInEst } from './stats.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');

const GITHUB_TOKEN = process.env.GITHUB_TOKEN;
const TARGET_LOGIN = process.env.TARGET_LOGIN || 'sung-jungmin';

if (!GITHUB_TOKEN) {
  console.error('Error: GITHUB_TOKEN environment variable is required');
  process.exit(1);
}

const MONTH_NAMES = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

// Single GraphQL query — contributionCalendar's daily counts already aggregate
// ALL contribution types (commits, issues, PRs, reviews) across public AND
// private repos (including organization private). This is the only data source
// that doesn't require per-repo access permissions.
const QUERY = `
query($login: String!, $from: DateTime!, $to: DateTime!) {
  user(login: $login) {
    name
    login
    avatarUrl
    contributionsCollection(from: $from, to: $to) {
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            date
            contributionCount
          }
        }
      }
    }
  }
}
`;

const CREATED_QUERY = `query($login: String!) { user(login: $login) { createdAt } }`;

async function graphql(query, variables) {
  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      'Authorization': `bearer ${GITHUB_TOKEN}`,
      'Content-Type': 'application/json',
      'User-Agent': 'github-frontpage-bot',
    },
    body: JSON.stringify({ query, variables }),
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${response.statusText}`);
  }
  const json = await response.json();
  if (json.errors) {
    throw new Error(`GraphQL errors: ${JSON.stringify(json.errors)}`);
  }
  return json.data;
}

function transformMonths(weeks, year) {
  const monthMap = new Map();
  for (let m = 1; m <= 12; m++) monthMap.set(m, []);
  for (const week of weeks) {
    for (const day of week.contributionDays) {
      const [y, mStr] = day.date.split('-');
      if (Number(y) !== year) continue;
      monthMap.get(parseInt(mStr, 10)).push({ date: day.date, count: day.contributionCount });
    }
  }
  const months = [];
  for (let m = 1; m <= 12; m++) {
    const days = monthMap.get(m).sort((a, b) => a.date.localeCompare(b.date));
    const total = days.reduce((s, d) => s + d.count, 0);
    months.push({ month: m, name: MONTH_NAMES[m - 1], totalContributions: total, days });
  }
  return months;
}

async function fetchYear(year, currentYear) {
  // Both ends stay inside the year, so Jan 1 of the next year can't leak into the total.
  const from = `${year}-01-01T00:00:00Z`;
  const yearEnd = new Date(`${year}-12-31T23:59:59Z`);
  const now = new Date();
  const to = (now < yearEnd ? now : yearEnd).toISOString();

  const { user } = await graphql(QUERY, { login: TARGET_LOGIN, from, to });
  const months = transformMonths(user.contributionsCollection.contributionCalendar.weeks, year);

  return {
    meta: {
      generatedAt: now.toISOString(),
      year,
      login: TARGET_LOGIN,
      timezone: TIMEZONE,
      // A finished year is fetched one last time, then kept as a record.
      final: year < currentYear,
    },
    profile: {
      name: user.name || user.login,
      login: user.login,
      avatarUrl: user.avatarUrl,
      totalContributions: months.reduce((s, m) => s + m.totalContributions, 0),
    },
    months,
  };
}

async function main() {
  const dataDir = join(ROOT, 'data');
  mkdirSync(dataDir, { recursive: true });

  const currentYear = Number(todayInEst().slice(0, 4));
  // Start from the year the GitHub account was created.
  const { user } = await graphql(CREATED_QUERY, { login: TARGET_LOGIN });
  const startYear = Number(user.createdAt.slice(0, 4));
  for (let year = startYear; year <= currentYear; year++) {
    const path = join(dataDir, `contributions-${year}.json`);
    if (existsSync(path) && JSON.parse(readFileSync(path, 'utf8')).meta.final) {
      console.log(`${year}: final, skipped`);
      continue;
    }
    const output = await fetchYear(year, currentYear);
    writeFileSync(path, JSON.stringify(output, null, 2), 'utf8');
    console.log(`${year}: ${output.profile.totalContributions} contributions`);
  }
}

main().catch((err) => {
  console.error('Unexpected error:', err);
  process.exit(1);
});
