import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const token = process.env.GITHUB_TOKEN;
if (!token) {
  console.log('GITHUB_TOKEN is not set; skipping GitHub data fetch.');
  process.exit(0);
}

const { default: sharp } = await import('sharp');
const config = JSON.parse(await (await import('node:fs/promises')).readFile(new URL('./config.json', import.meta.url), 'utf8'));
const query = `query Profile($login: String!) {
  user(login: $login) {
    login name avatarUrl url location createdAt followers { totalCount }
    contributionsCollection {
      totalCommitContributions totalPullRequestContributions totalIssueContributions
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount contributionLevel } }
      }
    }
    repositories(first: 100, ownerAffiliations: OWNER, orderBy: {field: UPDATED_AT, direction: DESC}) {
      totalCount
      nodes {
        name description url stargazerCount isFork primaryLanguage { name color }
        languages(first: 20, orderBy: {field: SIZE, direction: DESC}) {
          edges { size node { name color } }
        }
        defaultBranchRef { target { ... on Commit { history(first: 1) { nodes { oid messageHeadline committedDate } } } } }
      }
    }
  }
}`;

const response = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ query, variables: { login: config.username } })
});
if (!response.ok) throw new Error(`GitHub GraphQL request failed: ${response.status} ${await response.text()}`);
const payload = await response.json();
if (payload.errors?.length) throw new Error(payload.errors.map(e => e.message).join('\n'));
const user = payload.data?.user;
if (!user) throw new Error(`GitHub user ${config.username} was not found.`);

const repos = user.repositories.nodes;
const languageBytes = {};
for (const repo of repos) for (const edge of repo.languages.edges) {
  const key = edge.node.name;
  languageBytes[key] = (languageBytes[key] ?? 0) + edge.size;
}
const languages = Object.entries(languageBytes).sort((a,b) => b[1]-a[1]).map(([name, bytes]) => ({ name, bytes, percent: 0 }));
const totalBytes = languages.reduce((sum, x) => sum + x.bytes, 0) || 1;
for (const item of languages) item.percent = +(item.bytes / totalBytes * 100).toFixed(2);
const days = user.contributionsCollection.contributionCalendar.weeks.flatMap(w => w.contributionDays);
let longest = { count: 0, start: null, end: null }, run = [];
for (const day of days) {
  if (day.contributionCount > 0) run.push(day);
  else { if (run.length > longest.count) longest = { count: run.length, start: run[0].date, end: run.at(-1).date }; run = []; }
}
if (run.length > longest.count) longest = { count: run.length, start: run[0].date, end: run.at(-1).date };
let current = 0;
for (let i = days.length - 1; i >= 0 && days[i].contributionCount > 0; i--) current++;
const today = new Date().toISOString().slice(0,10);
const currentDay = days.find(d => d.date === today);
if (!current && currentDay?.contributionCount > 0) current = 1;
const stars = repos.reduce((sum, repo) => sum + repo.stargazerCount, 0);
const commits = user.contributionsCollection.totalCommitContributions;
const prs = user.contributionsCollection.totalPullRequestContributions;
const issues = user.contributionsCollection.totalIssueContributions;
const latestCommits = repos.flatMap(repo => (repo.defaultBranchRef?.target?.history?.nodes ?? []).map(c => ({
  repo: repo.name, message: c.messageHeadline, date: c.committedDate, sha: c.oid
}))).sort((a,b) => b.date.localeCompare(a.date)).slice(0, 8);

const data = {
  fetchedAt: new Date().toISOString(), username: user.login, name: user.name,
  avatarUrl: user.avatarUrl, profileUrl: user.url, followers: user.followers.totalCount,
  stats: { commits, prs, issues, stars, repos: user.repositories.totalCount },
  calendar: { totalContributions: user.contributionsCollection.contributionCalendar.totalContributions, days },
  streak: { current, longest: longest.count, longestStart: longest.start, longestEnd: longest.end },
  languages, repositories: repos.map(r => ({ name: r.name, description: r.description, url: r.url, stars: r.stargazerCount, language: r.primaryLanguage?.name ?? 'Other', color: r.primaryLanguage?.color ?? '#9b8b89', isFork: r.isFork })),
  latestCommits
};
await mkdir(new URL('./data/', import.meta.url), { recursive: true });
await writeFile(new URL('./data/github.json', import.meta.url), JSON.stringify(data, null, 2));
try {
  const avatar = await fetch(user.avatarUrl);
  if (avatar.ok) {
    const bytes = Buffer.from(await avatar.arrayBuffer());
    await mkdir(path.dirname(config.photo), { recursive: true });
    await sharp(bytes).resize(512, 512, { fit: 'cover', position: 'attention' }).png().toFile(config.photo);
  }
} catch (error) { console.warn(`Could not download avatar: ${error.message}`); }
console.log(`Fetched public GitHub data for ${user.login}: ${repos.length} repositories, ${days.length} contribution days.`);
