// Permanent daily token history. update-usage.mjs records every run; running this file directly backfills older days.
//   node scripts/usage-history.mjs          backfill from all local logs and print lifetime totals
// A day keeps the largest value ever seen, so pruned logs never lower it and reruns never double count.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const file = new URL('../src/data/claude-usage/history/daily.json', import.meta.url);
const lifetimeFile = new URL('../src/data/claude-usage/history/lifetime.json', import.meta.url);
const pc2File = new URL('../src/data/claude-usage/pc2.json', import.meta.url);

const tokens = {
  claude: r => r.daily,
  codex: r => Object.fromEntries(Object.entries(r.daily).map(([d, row]) => [d, row.total_tokens])),
  antigravity: r => Object.fromEntries(Object.entries(r.daily).map(([d, row]) => [d, row.input + row.cache + row.output])),
  metamuse: r => r.daily,
  grok: r => Object.fromEntries(Object.entries(r.daily).map(([d, row]) => [d, row.input + row.output])),
};

function keepMax(target, days) {
  for (const [day, value] of Object.entries(days)) if (value > (target[day] || 0)) target[day] = value;
}

// results: { claude, codex, antigravity, metamuse, grok } as printed by the measurement scripts.
export function record(results) {
  const history = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { pc1: {}, pc2: {}, manual: [] };
  for (const [agent, read] of Object.entries(tokens)) keepMax(history.pc1[agent] ??= {}, read(results[agent]));
  if (existsSync(pc2File)) {
    const pc2 = JSON.parse(readFileSync(pc2File, 'utf8'));
    for (const [agent, days] of Object.entries(pc2.days)) keepMax(history.pc2[agent] ??= {}, Object.fromEntries(Object.entries(days).map(([d, row]) => [d, row.totalTokens])));
  }
  mkdirSync(new URL('.', file), { recursive: true });
  const sorted = group => Object.fromEntries(Object.entries(group).map(([agent, days]) => [agent, Object.fromEntries(Object.entries(days).sort())]));
  const tmp = new URL(`${file.href}.tmp`);
  writeFileSync(tmp, `${JSON.stringify({ ...history, pc1: sorted(history.pc1), pc2: sorted(history.pc2) }, null, 2)}\n`);
  renameSync(tmp, file);
  writeFileSync(lifetimeFile, `${JSON.stringify(summarize(history, '0000-00-00'), null, 2)}\n`);
  return history;
}

export function summarize(history, since) {
  const months = {}, agents = {};
  let total = 0;
  const add = (day, agent, value) => {
    if (day < since) return;
    months[day.slice(0, 7)] = (months[day.slice(0, 7)] || 0) + value;
    agents[agent] = (agents[agent] || 0) + value;
    total += value;
  };
  for (const group of [history.pc1, history.pc2]) for (const [agent, days] of Object.entries(group)) for (const [day, value] of Object.entries(days)) add(day, agent, value);
  for (const row of history.manual) add(row.day, row.agent, row.totalTokens);
  return { since, total, agents, months: Object.fromEntries(Object.entries(months).sort()) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const env = { ...process.env, USAGE_DAYS: '3650' };
  const results = Object.fromEntries(Object.keys(tokens).map(agent => {
    const script = fileURLToPath(new URL(`./${agent === 'metamuse' ? 'meta-muse' : agent}-usage.mjs`, import.meta.url));
    let out;
    // A script exits 1 when some files fail to parse; it still prints the totals and the errors.
    try { out = execFileSync(process.execPath, [script], { env, encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 }); }
    catch (error) { if (!error.stdout) throw error; out = error.stdout; }
    const result = JSON.parse(out);
    if (result.errors?.length) console.error(`${agent}: ${result.errors.length} errors, first: ${result.errors[0]}`);
    return [agent, result];
  }));
  const history = record(results);
  const first = Object.fromEntries(Object.entries(history.pc1).map(([agent, days]) => [agent, Object.keys(days).sort()[0] || null]));
  console.log(JSON.stringify({ first, ...summarize(history, '0000-00-00') }, null, 2));
}
